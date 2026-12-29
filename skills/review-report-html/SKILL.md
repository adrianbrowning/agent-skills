---
name: review-report-html
description: Render a code review, audit, test-validity review or any findings report as one self-contained, filterable HTML file. You write a JSON data file, and a bundled script makes the HTML (escaping, severity colours, filters, issue cross-check, copyable AI fix prompts). Use this whenever a review or audit result must go to an .html file, for example "write the review to html", "make an HTML report of the findings", or "export the audit". Use it even if the user does not say "template". Do not hand-write the HTML for a report.
---

# review-report-html

Do not write report HTML by hand. Write the findings as JSON, then run the renderer. The renderer escapes all text, so code, `<`, `&` and quotes in findings are safe.

## Steps

1. Write the report data to a temporary JSON file (schema below). `references/example.json` shows every section type.
2. Render it:
   ```bash
   node ~/.agents/skills/review-report-html/scripts/render.mjs <data.json> [out.html] --open
   ```
   - When you give no `out.html`, the file goes to `$TMPDIR/<title-slug>-<timestamp>.html`. The script prints the path.
   - `-` reads JSON from stdin.
   - When the data is not valid, the script stops with exit code 1 and gives a JSON path, for example `$.sections[2].items[4].severity: must be a non-empty string`. Fix that field and run the script again.
3. Give the user the absolute path.

To change the look for all reports, edit `assets/template.html` (CSS and filter script). Do not put styles in the JSON.

## Text format

All text fields accept a small Markdown subset: `` `code` ``, `**bold**`, `[text](https://…)`, fenced code blocks, `- ` or `1. ` lists, and blank lines between paragraphs. When `repo` is set, `#123` becomes a link to that GitHub issue. Raw HTML is shown as text.

## Schema

```jsonc
{
  "title": "faxios: full project review",      // required
  "lede": "origin/main `295ce821` · scope …",   // optional subtitle
  "repo": "owner/name",                         // optional; links #N and `issues`
  "toc": true,                                  // optional table of contents
  "verdict": { "level": "fail|warn|pass|info", "label": "Changes Required", "text": "…" },
  "stats": [{ "value": 2, "label": "Critical", "tone": "crit|high|med|low|info|ok" }],
  "severities": { "Blocker": "crit", "High": "high", "Medium": "med", "Low": "low" },
  "promptFooter": "Add a regression test … `pnpm check` must pass.",
  "sections": [ /* see below; shown in this order */ ],
  "footer": ":surfer: AI-authored review."
}
```

- `severities` is optional. It sets the colour tone of each severity name and the sort order in filters and tables. Built-in names: Blocker and Critical (crit), High, Medium/Moderate (med), Low/Minor/Nit (low), Observation/Info (info). An unknown name gets `info`.
- `promptFooter` is the last line of each auto-generated AI fix prompt. Name the repo's real check command here.

### Section types

Each section can have `title`, `id` (default: a slug of the title) and `intro` (a short line under the heading).

| `type` | Fields | Use for |
|---|---|---|
| `findings` | `items: Finding[]`, `open`, `filters`, `defaultStatus` | Collapsible finding cards with filters for severity, issue status, tag and text |
| `crosscheck` | `unmatched` (text) | Tables of findings that are already tracked, partial or new. Built from all `findings` sections, so do not repeat data |
| `table` | `columns: string[]`, `rows: string[][]` | Verdict per area, matrices |
| `list` | `items: string[]`, `ordered` | Top fixes, repeated patterns, items that validation dropped |
| `prose` | `body` | Free text, "What was run" |

`findings` options:
- `open: true` shows the cards open. Use it for a short list of blockers.
- `filters: false` removes the filter bar. A section with fewer than 2 items has no filter bar.
- `defaultStatus`: `"untracked"` (new and partial) or a status. It sets the first filter value.

### Finding

```jsonc
{
  "title": "`withCredentials: false` drops same-origin cookies", // required
  "severity": "Critical",                                         // required
  "id": "B1",                     // optional; otherwise numbered 1, 2, 3 … across the report
  "status": "new|partial|tracked",// optional; compared with the open issues
  "issues": [191],                // issue numbers for partial or tracked findings
  "gap": "What the issue does not say",  // for partial findings
  "tags": ["Bug", "Thermo"],      // reviewer domains or areas; makes a tag filter
  "where": ["src/fetch.ts:370-373"],     // string or array
  "foundBy": "Bug, Thermo (Bug-1 + Thermo-9)",
  "fields": {                     // headed blocks, shown in this key order
    "Problem": "…", "Evidence": "```ts\n…\n```", "Escaping bug": "…", "Fix": "…"
  },
  "validator": "How a validator confirmed it",
  "prompt": true                  // true: make a copyable fix prompt from the fields; or give your own text
}
```

Choose `fields` names that suit the review. For example, a code review uses Problem / Evidence / Impact / Fix, and a test-validity review uses Problem / Escaping bug / Fix. Give `prompt: true` only for findings that a person can fix. Do not give it for observations that are already tracked.

## Notes

- Put each fact in one place. A crosscheck table and a "top fixes" list are short summaries of findings, not copies of their full text.
- Keep evidence short: the line, the command and the output that prove the claim. Long output belongs in a fenced block in `Evidence`.
- The file has no external requests, so it works offline and when it is attached to an issue.
