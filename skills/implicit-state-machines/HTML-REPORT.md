# HTML report

One self-contained HTML file in the OS temp directory. Tailwind and Mermaid come from CDNs; everything else is static. [assets/report-template.html](assets/report-template.html) holds the scaffold, the header, the stat tiles, one example card per diagram pattern, the "not state machines" list and the top recommendation. Copy it, replace every `{{…}}`, duplicate the card that fits each candidate, and delete the example cards you did not use.

## Header

Repo and branch, date, title, one sentence defining an implicit state machine, and the legend (module/state box, dashed seam, red illegal state, dark deep module). Then:

- **Stat tiles**: state machines, confirmed prod bugs, Strong, Worth exploring, Speculative. Compute them from the finished cards. Strong + Worth exploring + Speculative = state machines; confirmed prod bugs = cards with a "prod bug ✔" badge.
- **Scope line**: included paths, exclusions, who read what (scout vs you), the ✔/◌ legend, "Nothing was run" (or what was), and the ADR/glossary status.

## Card anatomy

One `<article id="cN">` per candidate. A candidate never shares a card or a table row with another: the reader picks from the cards, so every candidate needs its own before/after.

- **Title**: names the change, not the file ("Split fetched from stored in Account change detection").
- **Badges**: strength (`Strong` emerald, `Worth exploring` amber, `Speculative` slate); dependency category from `codebase-design` (`in-process`, `local-substitutable`, `ports & adapters`, `mock`); evidence (`prod bug ✔`, `risk ✔`, `likely bug ✔ code · ◌ effect`, `local-dev hang ◌`, `no bug ✔`, `inactive ◌`, `dead code ◌`).
- **Files**: `font-mono text-sm` list with line ranges.
- **Before / After**: two columns, the centrepiece. Before shows the scattered fields or the illegal path in red; After shows the one state field or the guarded transition.
- **Problem**: one sentence. Name the illegal state and who sees it.
- **Solution**: one sentence. Name the state field, union or guard, and where it lives.
- **Wins**: bullets, six words or fewer, in glossary terms ("locality: terminal rule in one module").
- **UX · DX · AX**: one small grey line, one clause each.

No paragraphs. If a diagram needs a paragraph, redraw the diagram.

## Diagram patterns

Mix them; a report where every card is the same diagram reads as generic.

| Pattern | Use when | Template example |
|---|---|---|
| Mermaid `stateDiagram-v2`, illegal state in red | The states and transitions are the point | card 1 |
| Flag boxes | Several fields with no guard; list each field and each illegal combination in red | card 2 (before) |
| Mermaid `flowchart` with red writers | One rule copied across several writers or modules | card 3 (before) |
| Deep module box | After: one module owns the state, internals faded | card 3 (after) |
| Mermaid `sequenceDiagram` | Re-entrancy, double close, check-then-write races | card 4 (before) |
| Assessment box | An already-explicit machine where the recommendation is "small tidy only" | card 5 (after) |

Mermaid notes:

- Put `direction LR` on state diagrams so before/after fit side by side.
- Mark an illegal state with `classDef bad fill:#fee2e2,stroke:#dc2626` and `class Name bad`.
- Keep transition labels short. The first `:` on a transition line starts the label, so write `A --> B: hash equal`, and keep further colons and semicolons out of the label.
- HTML-escape `<`, `>` and `&` in labels inside `<pre class="mermaid">`.

## Closing sections

- **Checked and not state machines**: a `<details>` list grouped by reason (loop-local flags, one-time initialisers with a throw guard, explicit result types, already-explicit machines, promise/protocol status fields, stateless handlers). Small bugs found on the way that are not state machines go here too, with their evidence mark.
- **Top recommendation**: one dark card, an anchor link to the candidate, and one or two sentences: why first (data loss beats risk, small fix beats large), and which candidate comes next.

## Render check

Before you open the report for the user, load it in a headless browser and evaluate:

```js
({
  blocks: document.querySelectorAll("pre.mermaid").length,
  rendered: document.querySelectorAll("pre.mermaid svg").length,
  cards: document.querySelectorAll("article").length,
})
```

Mermaid renders the blocks one after another, so a count taken soon after load reports blocks as missing while they are still being drawn. Wait until `rendered === blocks` (poll for up to 15 s). A block that is still missing after that has a syntax error: its `<pre>` keeps the source text and Mermaid shows a "Syntax error" message in its place.

`rendered` must equal `blocks`, and `cards` must equal the "state machines" tile. Take one screenshot of a card to check the layout.

## Tone

Plain English and short. Use the `codebase-design` nouns and verbs exactly: module, interface, implementation, depth, deep, shallow, seam, adapter, leverage, locality. Name states in the code's own words (`idle`, `running`, `ended`), and name domain things in the project glossary's words.
