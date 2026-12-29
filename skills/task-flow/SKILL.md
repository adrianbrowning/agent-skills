---
name: task-flow
description: Simplified 4-state task workflow (TO-DO → Test-Ready → Dev-Ready → QA-Ready → done)
disable-model-invocation: true
---

# Task Flow Skill

Streamlined 4-state workflow for single-task execution. Routes beads issues through specialized agents using label-based state machine. Replaces complex orchestrators with simple shell script coordination.

## Overview

**Cost:** ~25k tokens/cycle (vs ~200k with Ralph loops)
**Max cycles:** 3 review attempts → escalate to `needs-manual-review`
**Commit policy:** Agents commit work, no auto-push

### State Machine

```
TO-DO → [planner] → Test-Ready
         ↓
Test-Ready → [test-writer] → Dev-Ready
              ↓
Dev-Ready → [implementer] → QA-Ready
             ↓               ↓
          [reviewer] ← ─ ─ ─ ┘
             ↓
           done (or needs-manual-review after 3 cycles)
```

**Rework loop:** QA-Ready → reviewer → needs-revision → implementer → QA-Ready

## State Routing Rules

| Current Label | Agent Called | Next Label | Notes |
|--------------|-------------|-----------|--------|
| `TO-DO` | planner | `Test-Ready` | Scopes requirements, acceptance criteria |
| `Test-Ready` | test-writer | `Dev-Ready` | Writes failing tests (RED phase) |
| `Dev-Ready` | implementer | `QA-Ready` | Implements + refactors (GREEN + REFACTOR) |
| `QA-Ready` | reviewer | `done` or `needs-revision` | Quality gate, max 3 cycles |
| `needs-revision` | implementer | `QA-Ready` | Rework attempt, preserves cycle count |

**Escalation:** After 3rd `needs-revision` → `needs-manual-review` (exit state machine)

## Handoff Protocol

Each agent **MUST** append structured notes to beads issue via `bd update <id> --notes="..."`. State file `.claude/task-flow/state.txt` tracks cycle count.

### Planner Output
```
## Planner Review
- Requirements: <concise list>
- Acceptance criteria: <testable conditions>
- Files affected: <list>
- Edge cases: <any concerns>
```

### Test-Writer Output
```
## Test-Writer Results
- Test files created: <paths>
- RED confirmed: <failing test count>
- Coverage: <key scenarios tested>
```

### Implementer Output
```
## Implementer Results
- GREEN: <tests passing count>
- REFACTOR: <changes made>
- Commit: <commit hash>
- Cycle: <N of 3>
```

### Reviewer Output
```
## Reviewer Decision
- Status: APPROVED | NEEDS_REVISION
- Issues: <list if needs revision>
- Cycle: <N of 3>
- Action: <next label or escalation>
```

## Skill Integrations

### mw-mr-mf (Implementer)
**Purpose:** Make it Work → Make it Right → Make it Fast philosophy
**Usage:** Guides GREEN + REFACTOR phases, prevents premature optimization
**Activation:** Automatic when implementer agent invoked

### tdd-integration (Test-Writer)
**Purpose:** RED-GREEN-REFACTOR enforcement
**Usage:** Ensures tests fail before implementation
**Activation:** Automatic when test-writer agent invoked

### code-review (Reviewer)
**Purpose:** Quality gate checks
**Usage:** Scans for AI patterns, defensive checks, over-engineering
**Activation:** Automatic when reviewer agent invoked

## Invocation

```bash
# Process next ready task
./task-step.sh

# Manual agent call (for debugging)
claude --agent .claude/task-flow/agents/planner.md
```

## Error Recovery

- **Agent failure:** Preserves label, logs to issue notes
- **Cycle overflow:** Auto-labels `needs-manual-review`
- **State file corruption:** Regenerate from beads issue history
