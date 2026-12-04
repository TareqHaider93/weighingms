# Skill: Bolt Workspace

---

## Goal

Give a bolt the git worktree it is built in, with the local files the build needs, so that several
bolts can be in flight at the same time without colliding.

---

## Input

- **Required**: `--bolt-id` - The bolt instance ID (e.g. `012-orgatex-integration`)

---

## When to Use

Every time a bolt starts. The workspace is created once and reused for the whole bolt.

---

## Process

### 1. Provision the Workspace

```bash
bash .specsmd/aidlc/scripts/new-bolt-worktree.sh {bolt-id}
```

The script:

- Refuses to run from inside a worktree (worktrees cannot be nested).
- Verifies that `memory-bank/bolts/{bolt-id}/bolt.md` exists. **It never creates bolt files.**
- Creates the branch `bolt/{bolt-id}` from `origin/main`.
- Creates the worktree `../weighingms-worktrees/bolt-{bolt-id}`.
- Copies the untracked local files the build needs: the root `.env` and
  `.specsmd/aidlc/scripts/node_modules/`.
- Generates the Prisma client in `src/api`.
- Writes `.bolt-worktree.json` in the worktree.
- Prints `WORKTREE_PATH=<path>` as its last line.

**If the worktree already exists**, the script says so and changes nothing. That is the resume case:
use the path it prints.

### 2. Work in the Worktree

Everything for the rest of the bolt — reading the memory bank, editing the code, running the tests,
committing — happens in the worktree, not in the main checkout.

```bash
cd {WORKTREE_PATH}
```

### 3. Do Not Create Workspaces by Hand

No `git worktree add`, no `git checkout -b`, no manual copying. The script is the single entry point,
so that every workspace is identical and the local files are never forgotten.

---

## What the Script Guarantees

- [ ] The branch `bolt/{bolt-id}` exists and is based on `origin/main`
- [ ] The worktree is at `../weighingms-worktrees/bolt-{bolt-id}`
- [ ] `.env` is present at the worktree root
- [ ] `.specsmd/aidlc/scripts/node_modules/` is present, so the AI-DLC scripts run
- [ ] `src/api/generated/prisma/` is populated
- [ ] `.bolt-worktree.json` records the slug, branch, path and base commit

---

## Parallelism

Several bolts may be in flight at once. The `requires_bolts` / `enables_bolts` frontmatter is a
scheduling graph: it decides which bolts are *ready*, not which one runs next.

Two rules follow from this, and they are enforced by the completion scripts rather than by the agent:

1. **Complete a bolt with the cascade off**, on its own branch:

   ```bash
   node .specsmd/aidlc/scripts/bolt-complete.cjs {bolt-id} --last-stage {stage} --no-cascade
   ```

   The unit brief and the requirements file are shared with other bolts; they are written after the
   merge instead.

2. **After the pull request is merged**, in the main checkout:

   ```bash
   node .specsmd/aidlc/scripts/status-integrity.cjs --fix-cascade
   ```

3. **Before the pull request is opened**, sync the branch with main and push it:

   ```bash
   bash .specsmd/aidlc/scripts/sync-bolt-branch.sh {bolt-id}
   ```

   Bolts are worked on in parallel but land on main in sequence. A branch that started before
   another bolt was merged is behind main, and its pull request would conflict. The script merges
   `origin/main` into the branch, resolves the conflicts, checks that the branch's own files
   survived, and pushes.

   It refuses to resolve a conflict where the two sides hold different content — that one is for a
   human, because taking either side would silently discard the other's version. **Never
   force-push**: a rejected push means main moved while the branch was syncing, and the answer is
   to run the script again.

---

## Output

```markdown
## Workspace Ready

- **Bolt**: {bolt-id}
- **Branch**: bolt/{bolt-id}
- **Worktree**: {WORKTREE_PATH}
- **Base**: {base commit}

Ready to proceed.
```

---

## Related

- `bolt-start.md` — executes the bolt's stages (Step 0 is the workspace)
- `bolt-list.md` — lists the bolts and which are ready
- `memory-bank/standards/git-workflow.md` — the convention this skill enforces
