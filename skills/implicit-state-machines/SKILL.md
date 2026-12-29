---
name: implicit-state-machines
description: Find implicit state machines (lifecycle hidden in flags, overloaded return values, status columns), report them as a visual HTML review, then grill through the one you pick.
disable-model-invocation: true
---

# Implicit State Machines

An **implicit state machine** is a lifecycle whose states and legal transitions live in the reader's head instead of in one place: several mutable flags whose combinations mean "running" or "closing", a `false` that means both "unchanged" and "failed", a `VarChar` status column written by three modules, an S3 object that doubles as a "processed" marker. The cost is **illegal states**: combinations the code can reach but no one designed for. That is where the bugs are.

The aim is to raise UX (no silent data loss, no wrong dashboards), DX (one place to read a lifecycle) and AX (states a model can grep for and type-check) without breaking anything. Breaking nothing means this skill reports and recommends; it changes code only after the user picks a candidate and the grilling loop settles the design.

Use the vocabulary from the `codebase-design` skill (**module**, **interface**, **seam**, **depth**, **leverage**, **locality**, the deletion test). Read it first if it is not already loaded. Read `GLOSSARY.md` and `docs/adr/` if they exist; an ADR that forbids a change is surfaced only when the friction is real enough to reopen it.

## 1. Scope

Decide where to look before you look. If the user named a package or pain point, take it. Otherwise list source files by size and walk `git log --name-only` back a few months to find hot spots. Exclude generated code, vendored code, tests, `.d.ts`, SQL query folders and fixtures, and write the exclusions down: they go in the report header.

Done when: you have a written scope (included paths, excluded paths) and a split of it into the area you read yourself (the hot spot, usually the most stateful production module) and the rest.

## 2. Hunt

Start two things in the same turn:

- **A read-only scout** over the rest of the scope. Give it this task, with the paths filled in:

  > Find IMPLICIT state machines in TypeScript code: places where lifecycle/status is encoded by several mutable booleans/nullable fields/magic strings whose combinations imply states and transitions (e.g. `let started=false; let stopping=false; let current: X|null`), or status strings set ad hoc in many places without a declared union/transition rule. Also: return values that overload one value with several outcomes, free-text DB status columns, external objects (files, S3 keys, rows) used as progress markers, flags set inside async callbacks (re-entrancy), magic numbers used as states.
  >
  > Search {{paths}}. SKIP {{exclusions}} and {{area you read yourself}}.
  >
  > For each candidate: file:line range, the variables involved, the implied states and transitions, whether illegal combinations are reachable (concrete bug or only risk), whether it is production code or local dev/legacy, and who reads the state (logs, DB, dashboards, tests). Rank by impact. Also say explicitly which suspicious-looking spots are NOT state machines (e.g. loop-local flags). Quote the key lines.

- **Your own read** of the hot-spot area, whole files, not grep hits. Grep finds the signals; only reading finds the transitions.

Signals worth a grep while the scout runs: module- or class-level `let x = false|null|""`, `private`/`#` boolean fields, `status|state|phase|mode` string literals, `hasRun|started|ended|closed|running|idle`, `false | T` return types, `findUnique` followed by a write outside a transaction, `setInterval` next to a flag.

Read the scout's full result, not the preview. If it is long, page through it until you have seen every candidate and the "not state machines" list.

Done when: every candidate has states, transitions, reachability and readers written down, and the false positives are listed.

## 3. Verify and grade

For each candidate the scout calls a bug, read the quoted lines yourself and trace the path that reaches the illegal state. Mark each candidate:

| Evidence | Meaning |
|---|---|
| ✔ | You read the lines and traced the path |
| ◌ | Scout finding, not re-checked |
| `[INFERENCE]` | The code is real but the effect (a race, a throw) is not observed |

Then grade it:

| Finding | Strength |
|---|---|
| Confirmed production bug (✔) with a small, local fix | **Strong** |
| Likely bug, or an illegal state reachable only under concurrency or retries | **Worth exploring** |
| Representable but unreachable, local-dev only, inactive code, or a deletion | **Speculative** |

An already-explicit machine (a single state field, a reconciler, an event log that tests assert on) is a "no bug" card or a "not a state machine" entry. Recommending a phase enum where events already form the tested state log adds interface without leverage; say so.

Done when: every card has an evidence mark and a strength, and the bug count you will print equals the number of ✔ production bugs.

## 4. Report

Write a self-contained HTML file to `${TMPDIR:-/tmp}/state-machines-<YYYYMMDD-HHMMSS>.html`. Start from [assets/report-template.html](assets/report-template.html) and follow [HTML-REPORT.md](HTML-REPORT.md) for the card anatomy, diagram patterns and the consistency checks. [assets/example-report.html](assets/example-report.html) is a finished report (11 cards) that shows the level of detail to aim for.

Every candidate gets a full card: files, before/after diagram, Problem, Solution, Wins, and the UX · DX · AX line. Order cards by strength, then impact. End with the "Checked and not state machines" list and a **Top recommendation**: the one you would tackle first and why.

Before you show it, render it in a headless browser and check that every `pre.mermaid` became an `svg` and that the stat tiles match the cards. Then open it (`open` on macOS, `xdg-open` on Linux) and give the user the absolute path.

Done when: the file renders with zero Mermaid errors, the counts match, and the user has the path.

## 5. Ask, then grill

Do not propose interfaces or edit code yet. Ask with the `ask` tool: "Which of these would you like to explore?", one radio per Strong/Worth-exploring candidate, one for the speculative group, the top recommendation preselected.

When the user picks one, run the `grilling` skill on it: where the state field lives, what the union is, which transitions are legal, which module owns the guard, what happens to existing tests (delete the ones that assert on the illegal state), and how the fix is verified. Keep `GLOSSARY.md` current with the `domain-modeling` skill when a new state name settles. If the user rejects a candidate for a reason a future run would need, offer to record it as an ADR.

Implement only after the user confirms the shared understanding, using the repo's own workflow skill (for example `do-work` or `tdd`) and its check commands.
