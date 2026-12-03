#!/usr/bin/env bash
#
# specsmd Bolt Workspace Provisioner
#
# Creates the git worktree and branch a bolt is executed in, and copies the
# untracked local files the build needs.
#
# Usage:
#   bash .specsmd/aidlc/scripts/new-bolt-worktree.sh <bolt-id> [--install]
#
#   <bolt-id>   The bolt directory under memory-bank/bolts/, e.g.
#               "012-orgatex-integration". A bare number ("012") is accepted
#               and resolved against the directory listing.
#
#   --install   Also run "pnpm install --frozen-lockfile" in the new worktree.
#               Off by default because it is the slowest step.
#
# Naming (must match the existing worktrees):
#   branch   bolt/<bolt-id>
#   worktree ../weighingms-worktrees/bolt-<bolt-id>
#   base     origin/main
#
# The script is idempotent: running it again for a bolt that already has a
# worktree prints the path and exits 0 without changing anything.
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

cd "$REPO_ROOT"

# --- arguments ------------------------------------------------------------------

BOLT_ID=""
DO_INSTALL="false"

for arg in "$@"; do
    case "$arg" in
        --install)
            DO_INSTALL="true"
            ;;
        --help | -h)
            sed -n '3,25p' "${BASH_SOURCE[0]}" | sed 's/^# \{0,1\}//'
            exit 0
            ;;
        -*)
            echo "Error: unknown option '$arg'." >&2
            echo "Usage: bash $0 <bolt-id> [--install]" >&2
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
    echo "Usage: bash $0 <bolt-id> [--install]" >&2
    exit 1
fi

# --- guard: never nest a worktree inside a worktree ----------------------------

GIT_DIR="$(git rev-parse --git-dir 2>/dev/null || true)"
GIT_DIR_ABS="$(cd "$GIT_DIR" 2>/dev/null && pwd || echo "")"
TOPLEVEL="$(git rev-parse --show-toplevel)"

case "$GIT_DIR_ABS" in
    */worktrees/*)
        echo "Error: this script is already running inside a git worktree." >&2
        echo "       Worktrees cannot be nested." >&2
        echo "       Current worktree: $TOPLEVEL" >&2
        echo "       Run it from the main checkout instead." >&2
        exit 1
        ;;
esac

if [ "$TOPLEVEL" != "$REPO_ROOT" ]; then
    echo "Error: '$REPO_ROOT' is not the main checkout of this repository." >&2
    echo "       The current worktree is '$TOPLEVEL'." >&2
    exit 1
fi

# --- resolve the bolt directory -------------------------------------------------

BOLTS_DIR="$REPO_ROOT/memory-bank/bolts"

if [ ! -d "$BOLTS_DIR" ]; then
    echo "Error: no memory-bank/bolts directory at '$BOLTS_DIR'." >&2
    exit 1
fi

if [ -d "$BOLTS_DIR/$BOLT_ID" ]; then
    SLUG="$BOLT_ID"
else
    # Accept a bare number prefix, e.g. "012".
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

BOLT_FILE="$BOLTS_DIR/$SLUG/bolt.md"

if [ ! -f "$BOLT_FILE" ]; then
    echo "Error: bolt file not found: $BOLT_FILE" >&2
    exit 1
fi

BRANCH="bolt/$SLUG"
BRANCH_SLUG="$(basename "$BRANCH")"
WORKTREE_NAME="bolt-$SLUG"
WORKTREE_ROOT="$(dirname "$REPO_ROOT")/weighingms-worktrees"
WORKTREE_PATH="$WORKTREE_ROOT/$WORKTREE_NAME"
MANIFEST="$WORKTREE_PATH/.bolt-worktree.json"

echo "Bolt:      $SLUG"
echo "Branch:    $BRANCH"
echo "Worktree:  $WORKTREE_PATH"

# --- already provisioned? -------------------------------------------------------

if [ -d "$WORKTREE_PATH" ]; then
    echo ""
    echo "Worktree already exists. Nothing to do."
    echo ""
    echo "WORKTREE_PATH=$WORKTREE_PATH"
    exit 0
fi

# --- fetch the base -------------------------------------------------------------

if git remote get-url origin >/dev/null 2>&1; then
    git fetch origin --quiet || echo "Warning: could not fetch origin; using the local ref."
else
    echo "Warning: no 'origin' remote; using the local 'main' branch as the base."
fi

if git show-ref --verify --quiet "refs/heads/$BRANCH"; then
    BASE_REF="$BRANCH"
    CREATE_BRANCH="false"
    echo "Branch '$BRANCH' already exists; attaching it."
else
    if git show-ref --verify --quiet refs/remotes/origin/main; then
        BASE_REF="origin/main"
    else
        BASE_REF="main"
    fi
    CREATE_BRANCH="true"
fi

# --- create the worktree --------------------------------------------------------

mkdir -p "$WORKTREE_ROOT"

if [ "$CREATE_BRANCH" = "true" ]; then
    git worktree add -b "$BRANCH" "$WORKTREE_PATH" "$BASE_REF"
else
    git worktree add "$WORKTREE_PATH" "$BRANCH"
fi

# --- copy the untracked local files the build needs -----------------------------

# The repository keeps a single .env at its root; prisma.config.ts loads it by
# the relative URL "../../.env", so no copy under src/api is needed.
if [ -f "$REPO_ROOT/.env" ]; then
    cp "$REPO_ROOT/.env" "$WORKTREE_PATH/.env"
    echo "Copied .env"
else
    echo "Warning: no .env at the repository root; Prisma commands will fail until one is copied."
fi

# The AI-DLC completion scripts need fs-extra and js-yaml. scripts/node_modules
# is untracked by design, so a fresh worktree does not have it.
if [ -d "$REPO_ROOT/.specsmd/aidlc/scripts/node_modules" ]; then
    rm -rf "$WORKTREE_PATH/.specsmd/aidlc/scripts/node_modules"
    cp -r "$REPO_ROOT/.specsmd/aidlc/scripts/node_modules" "$WORKTREE_PATH/.specsmd/aidlc/scripts/node_modules"
    echo "Copied .specsmd/aidlc/scripts/node_modules"
else
    echo "Warning: no .specsmd/aidlc/scripts/node_modules in the main checkout;"
    echo "         bolt-complete.cjs and status-integrity.cjs will not run there."
fi

# --- dependencies ----------------------------------------------------------------

if [ "$DO_INSTALL" = "true" ]; then
    echo ""
    echo "Installing dependencies..."
    (cd "$WORKTREE_PATH" && pnpm install --frozen-lockfile)
else
    echo ""
    echo "Skipped 'pnpm install'. Run it in the worktree if the build needs it:"
    echo "  (cd \"$WORKTREE_PATH\" && pnpm install --frozen-lockfile)"
fi

# --- prisma client ----------------------------------------------------------------

if [ -d "$WORKTREE_PATH/src/api" ]; then
    if command -v pnpm >/dev/null 2>&1; then
        echo "Generating the Prisma client..."
        (cd "$WORKTREE_PATH/src/api" && pnpm exec prisma generate) || {
            echo "Warning: prisma generate failed. Copy .env and re-run it." >&2
        }
    fi
fi

# --- manifest ---------------------------------------------------------------------

BASE_COMMIT="$(git -C "$WORKTREE_PATH" rev-parse HEAD)"

cat >"$MANIFEST" <<EOF
{
  "bolt": "$SLUG",
  "branch": "$BRANCH",
  "worktree": "$WORKTREE_PATH",
  "base": "$BASE_REF",
  "baseCommit": "$BASE_COMMIT",
  "created": "$(date -u +%Y-%m-%dT%H:%M:%SZ)"
}
EOF

echo ""
echo "Workspace ready."
echo ""
echo "WORKTREE_PATH=$WORKTREE_PATH"
