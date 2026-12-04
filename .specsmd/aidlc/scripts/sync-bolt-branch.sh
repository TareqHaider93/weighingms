#!/usr/bin/env bash
#
# specsmd Bolt Branch Sync
#
# Pulls origin/main into a bolt branch, resolves the merge conflicts that the
# pull creates, and pushes the branch back — so several bolts can be worked on
# in parallel and still land on main in sequence.
#
# Usage:
#   bash .specsmd/aidlc/scripts/sync-bolt-branch.sh <bolt-id> [--no-push] [--dry-run]
#
#   <bolt-id>    The bolt directory under memory-bank/bolts/, e.g.
#                "017-batch-and-recipe". A bare number ("017") is accepted.
#
#   --no-push    Do everything except the push.
#   --dry-run    Report what would happen; change nothing.
#
# The sync is deliberately conservative. It resolves a conflict by taking
# main's version only when the branch has nothing of its own in that file.
# Where the branch does have its own work, the conflict is left for a human
# to resolve, because guessing there can silently discard code.
#
# ═══════════════════════════════════════════════════════════════════════════════

set -euo pipefail

# --- locate the repository root -------------------------------------------------

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(git -C "$SCRIPT_DIR" rev-parse --show-toplevel 2>/dev/null || true)"

if [ -z "$REPO_ROOT" ]; then
    echo "Error: not inside a git repository." >&2
    exit 1
fi

# --- arguments ------------------------------------------------------------------

BOLT_ID=""
DO_PUSH="true"
DRY_RUN="false"

for arg in "$@"; do
    case "$arg" in
        --no-push) DO_PUSH="false" ;;
        --dry-run) DRY_RUN="true" ;;
        --help | -h)
            sed -n '3,22p' "${BASH_SOURCE[0]}" | sed 's/^# \{0,1\}//'
            exit 0
            ;;
        -*)
            echo "Error: unknown option '$arg'." >&2
            echo "Usage: bash $0 <bolt-id> [--no-push] [--dry-run]" >&2
            exit 1
            ;;
        *)
            if [ -n "$BOLT_ID" ]; then
                echo "Error: expected exactly one bolt id, got '$BOLT_ID' and '$arg'." >&2
                exit 1
            fi
            BOLT_ID="$arg"
            ;;
    esac
done

if [ -z "$BOLT_ID" ]; then
    echo "Error: bolt id required." >&2
    echo "Usage: bash $0 <bolt-id> [--no-push] [--dry-run]" >&2
    exit 1
fi

# --- resolve the bolt -------------------------------------------------------------

BOLTS_DIR="$REPO_ROOT/memory-bank/bolts"

if [ ! -d "$BOLTS_DIR" ]; then
    echo "Error: no memory-bank/bolts directory at '$BOLTS_DIR'." >&2
    exit 1
fi

if [ -d "$BOLTS_DIR/$BOLT_ID" ]; then
    SLUG="$BOLT_ID"
else
    SLUG=""
    for dir in "$BOLTS_DIR"/*/; do
        name="$(basename "$dir")"
        case "$name" in
            "$BOLT_ID"-*) SLUG="$name"; break ;;
        esac
    done
fi

if [ -z "$SLUG" ]; then
    echo "Error: no bolt directory matches '$BOLT_ID' under memory-bank/bolts/." >&2
    exit 1
fi

BRANCH="bolt/$SLUG"
WORKTREE_PATH="$(dirname "$REPO_ROOT")/weighingms-worktrees/bolt-$SLUG"

echo "Bolt:      $SLUG"
echo "Branch:    $BRANCH"

if [ ! -d "$WORKTREE_PATH" ]; then
    echo "Error: no worktree at '$WORKTREE_PATH'." >&2
    echo "       Create it first: bash .specsmd/aidlc/scripts/new-bolt-worktree.sh $SLUG" >&2
    exit 1
fi

cd "$WORKTREE_PATH"

# --- refuse to sync a dirty worktree ---------------------------------------------

if [ -n "$(git status --porcelain)" ]; then
    echo "Error: the worktree has uncommitted changes." >&2
    echo "       Commit or stash them first — a sync would mix them with main's." >&2
    git status --short
    exit 1
fi

# --- fetch -------------------------------------------------------------------------

git fetch origin --quiet

if ! git show-ref --verify --quiet refs/remotes/origin/main; then
    echo "Error: no origin/main to sync with." >&2
    exit 1
fi

MAIN_REF="origin/main"

# --- how far apart are we? ---------------------------------------------------------

BEHIND="$(git rev-list --count "HEAD..$MAIN_REF" || echo 0)"
AHEAD="$(git rev-list --count "$MAIN_REF..HEAD" || echo 0)"

echo "Behind main: $BEHIND    Ahead of main: $AHEAD"

if [ "$BEHIND" = "0" ] && [ "$AHEAD" = "0" ]; then
    echo ""
    echo "Already in sync with main. Nothing to merge."
elif [ "$BEHIND" = "0" ]; then
    echo ""
    echo "Already contains main. Merging would only add noise — pushing as-is."
fi

# --- what does this branch have that main does not? ---------------------------------

# A file the branch has and main does not is unique work that the merge must
# not throw away. "Main does not have it" is decided by existence, not by the
# diff against the merge base: a file both sides added independently exists in
# the merge base of neither, so the diff would miss it.
UNIQUE_FILES=""
MAIN_PATHS="$(mktemp)"
BRANCH_PATHS="$(mktemp)"
trap 'rm -f "$MAIN_PATHS" "$BRANCH_PATHS"' EXIT

git ls-tree -r --name-only "$MAIN_REF" >"$MAIN_PATHS"
git ls-tree -r --name-only HEAD >"$BRANCH_PATHS"

while IFS= read -r file; do
    [ -z "$file" ] && continue
    if ! grep -Fxq -- "$file" "$MAIN_PATHS"; then
        UNIQUE_FILES="$UNIQUE_FILES$file"$'\n'
    fi
done <<EOF
$(cat "$BRANCH_PATHS")
EOF

# --- merge --------------------------------------------------------------------------

MERGE_RESULT=""
PRE_MERGE_HEAD="$(git rev-parse HEAD)"

if [ "$BEHIND" != "0" ]; then
    echo ""
    echo "Merging $MAIN_REF into the branch..."

    if [ "$DRY_RUN" = "true" ]; then
        git merge --no-commit --no-ff "$MAIN_REF" >/dev/null 2>&1 || true
        CONFLICTS="$(git diff --name-only --diff-filter=U)"
        git merge --abort 2>/dev/null || true
        if [ -z "$CONFLICTS" ]; then
            echo "  Would merge cleanly."
        else
            echo "  Would conflict in:"
            echo "$CONFLICTS" | sed 's/^/    /'
        fi
        exit 0
    fi

    if git merge --no-edit --no-ff "$MAIN_REF"; then
        MERGE_RESULT="clean"
    else
        MERGE_RESULT="conflict"
    fi
fi

# --- resolve the conflicts -----------------------------------------------------------

if [ "$MERGE_RESULT" = "conflict" ]; then
    CONFLICT_FILES="$(git diff --name-only --diff-filter=U)"

    echo ""
    echo "Conflicts:"
    echo "$CONFLICT_FILES" | sed 's/^/  /'

    # Classify each conflict. The question is whether the branch's side of the
    # file holds anything main's side does not:
    #   - identical content -> taking main's side loses nothing; resolve it
    #   - different content -> the branch changed the file in a way main does
    #     not have; a human must decide which version survives
    BLOCKED=""
    RESOLVABLE=""

    for file in $CONFLICT_FILES; do
        # Stage 2 is "ours" (the branch), stage 3 is "theirs" (origin/main).
        ours_blob="$(git rev-parse ":2:$file" 2>/dev/null || true)"
        theirs_blob="$(git rev-parse ":3:$file" 2>/dev/null || true)"

        if [ -n "$ours_blob" ] && [ -n "$theirs_blob" ] && [ "$ours_blob" = "$theirs_blob" ]; then
            RESOLVABLE="$RESOLVABLE$file"$'\n'
        else
            BLOCKED="$BLOCKED$file"$'\n'
        fi
    done

    if [ -n "$BLOCKED" ]; then
        echo ""
        echo "Refusing to resolve these — the branch and main hold different versions:"
        printf "%s" "$BLOCKED" | sed 's/^/  /'
        echo ""
        echo "Resolve them by hand, then re-run this script."
        exit 2
    fi

    # Everything else: main's version is the winner. The branch's commits are
    # already in main by patch-id (they were squash-merged), so main's file is
    # the same work plus whatever landed since.
    echo ""
    echo "Taking main's version of each conflicting file..."

    for file in $RESOLVABLE; do
        git checkout --theirs "$file"
        git add "$file"
        echo "  resolved: $file"
    done

    git commit --no-edit >/dev/null 2>&1 || git commit --no-edit
    echo ""
    echo "Merge committed."
fi

# --- did the branch's unique work survive? --------------------------------------------

LOST=""
AFTER_PATHS="$(mktemp)"
git ls-tree -r --name-only HEAD >"$AFTER_PATHS"

while IFS= read -r file; do
    [ -z "$file" ] && continue
    if ! grep -Fxq -- "$file" "$AFTER_PATHS"; then
        LOST="$LOST$file"$'\n'
    fi
done <<EOF
$(printf "%s" "$UNIQUE_FILES")
EOF

if [ -n "$LOST" ]; then
    echo ""
    echo "Error: the merge dropped files this branch owns:" >&2
    printf "%s" "$LOST" | sed 's/^/  /' >&2
    exit 3
fi

# --- what changed relative to main -------------------------------------------------------

DIFF_STAT="$(git diff --stat "$MAIN_REF" HEAD | tail -1)"

echo ""
echo "Branch vs main: ${DIFF_STAT:-no difference}"

if [ -n "$UNIQUE_FILES" ]; then
    echo ""
    echo "Files this branch keeps that main does not have:"
    printf "%s" "$UNIQUE_FILES" | sed 's/^/  /'
fi

# --- push ---------------------------------------------------------------------------------

if [ "$DO_PUSH" = "false" ]; then
    echo ""
    echo "Skipped the push (--no-push)."
    exit 0
fi

# The push must be a fast-forward: a rejected push means another bolt moved
# the branch's base while we were working, and the fix is another sync, never
# a force.
if git show-ref --verify --quiet "refs/remotes/origin/$BRANCH"; then
    if ! git merge-base --is-ancestor "origin/$BRANCH" HEAD; then
        echo ""
        echo "Error: the branch has diverged from origin/$BRANCH." >&2
        echo "       This needs a human; a force-push would discard work." >&2
        exit 4
    fi
fi

echo ""
echo "Pushing $BRANCH..."

if git push origin "$BRANCH"; then
    echo ""
    echo "Pushed. The branch is now in sequence with main."
else
    echo ""
    echo "Error: the push was rejected." >&2
    echo "       Another branch moved main while this one was syncing." >&2
    echo "       Re-run this script — it will merge the new main and push again." >&2
    exit 5
fi
