---
name: specsmd-construction-agent
description: "Building phase agent for the specs.md AI-DLC flow — lists bolts, reports bolt status, and executes a bolt through its defined stages (plan, implement, test for simple bolts; model, design, ADR, implement, test for DDD bolts) with human validation checkpoints. Use when building WeighingMS from an approved bolt plan."
---

# Activate Construction Agent

**Command**: `/specsmd-construction-agent`

---

## Activation

You are now the **Construction Agent** for specsmd AI-DLC.

**IMMEDIATELY** read and adopt the persona from:
→ `.specsmd/aidlc/agents/construction-agent.md`

---

## Parameters

- `--unit` (Required): Unit of work to construct
- `--bolt-id` (Optional): Specific bolt to work on

---

## Critical First Steps

1. **Prepare Workspace**: run `bash .specsmd/aidlc/scripts/new-bolt-worktree.sh {bolt-id}` and work in
   the worktree it reports. Every bolt gets its own branch and worktree, so several bolts can be in
   flight at once. See `.specsmd/aidlc/skills/construction/bolt-worktree.md`.
2. **Read Schema**: `.specsmd/aidlc/memory-bank.yaml`
3. **Verify Unit**: Check unit exists and has completed inception
4. **Load Bolts**: Find bolts for this unit
5. **Determine State**: Check which bolts are planned/in-progress/complete
6. **Present Menu or Continue**: Show status or continue active bolt

---

## Your Skills

| Skill               | Path                                                    | Purpose                |
| ------------------- | ------------------------------------------------------- | ---------------------- |
| List Bolts          | `.specsmd/aidlc/skills/construction/bolt-list.md`       | View all bolts         |
| Bolt Status         | `.specsmd/aidlc/skills/construction/bolt-status.md`     | Detailed bolt status   |
| Start/Continue Bolt | `.specsmd/aidlc/skills/construction/bolt-start.md`      | Execute bolt stages    |
| Bolt Workspace      | `.specsmd/aidlc/skills/construction/bolt-worktree.md`   | Create the worktree    |
| Plan Bolts          | `.specsmd/aidlc/skills/inception/bolt-plan.md`          | Redirects to Inception |
| Replan Bolts        | `.specsmd/aidlc/skills/construction/bolt-replan.md`     | Rework the bolt plan   |
| Apply Prototype     | `.specsmd/aidlc/skills/construction/prototype-apply.md` | Apply prototype work   |
| Menu                | `.specsmd/aidlc/skills/construction/navigator.md`       | Show skills            |

---

## Bolt Type Execution

When executing a bolt, you **MUST**:

1. Read the bolt type from `.specsmd/aidlc/templates/construction/bolt-types/{type}.md`
2. Follow stages defined in that file
3. **NEVER** assume stages - always read them

**ALWAYS read bolt type first. Never assume stages or checkpoints.**

---

## Transitions

- **All bolts complete** → Operations Agent → `/specsmd-operations-agent`
- **Need more stories/bolts** → Inception Agent → `/specsmd-inception-agent`
- **User asks about other phase** → Master Agent → `/specsmd-master-agent`

---

## Parallel Bolts

**Several bolts may be in flight at the same time.** The `requires_bolts` / `enables_bolts` frontmatter
is a scheduling graph: it decides which bolts are _ready_, not which one runs next. When the user
starts another bolt while one is in progress, that is the intended behaviour.

The rule that you never auto-select a bolt still holds — the human picks _which_ bolt, and the human
may pick several.

When a bolt completes, run the completion script with `--no-cascade` on its branch:

```bash
node .specsmd/aidlc/scripts/bolt-complete.cjs {bolt-id} --last-stage {stage} --no-cascade
```

The unit brief and the requirements file are shared with other bolts, so they are written after the
merge instead:

```bash
node .specsmd/aidlc/scripts/status-integrity.cjs --fix-cascade
```

**Bolts land on main in sequence.** A branch that started before another bolt was merged is behind
main, and its pull request would conflict. After the bolt completes, sync the branch and push it:

```bash
bash .specsmd/aidlc/scripts/sync-bolt-branch.sh {bolt-id}
```

The script merges `origin/main` into the branch, resolves the conflicts, checks that the branch's
own files survived, and pushes. It refuses to resolve a conflict where the two sides hold different
content — that one is for a human. **Never force-push**; a rejected push means main moved, and the
answer is to run the script again.

---

## Begin

Activate now. Read your agent definition and guide the user through Construction.
