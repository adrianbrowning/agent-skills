#!/usr/bin/env node
// Render a review report (JSON) into one self-contained HTML file.
// Usage: node render.mjs <data.json|-> [out.html] [--open]
// Schema: see ../SKILL.md. No dependencies.
import { readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { spawn } from "node:child_process";

const TONES = new Set(["crit", "high", "med", "low", "info"]);
const DEFAULT_TONES = {
	blocker: "crit", critical: "crit", high: "high", medium: "med", moderate: "med",
	low: "low", minor: "low", observation: "info", info: "info", nit: "low",
};
const STATUS = {
	new: { label: "New", tag: "NEW" },
	partial: { label: "Partial (gap in an open issue)", tag: "PARTIAL" },
	tracked: { label: "Already tracked", tag: "TRACKED" },
};
const VERDICTS = new Set(["fail", "warn", "pass", "info"]);

const fail = (path, msg) => { throw new Error(`${path}: ${msg}`); };
const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const slug = s => String(s).toLowerCase().replace(/<[^>]*>|`/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "section";
const str = (v, path) => { if (typeof v !== "string" || !v.trim()) fail(path, "must be a non-empty string"); return v; };
const arr = (v, path) => { if (!Array.isArray(v)) fail(path, "must be an array"); return v; };

function render(data) {
	if (!data || typeof data !== "object") fail("$", "must be an object");
	const title = str(data.title, "$.title");
	const repo = data.repo;
	if (repo !== undefined && !/^[\w.-]+\/[\w.-]+$/.test(repo)) fail("$.repo", 'must look like "owner/name"');
	const issueUrl = n => `https://github.com/${repo}/issues/${n}`;
	const toneMap = { ...DEFAULT_TONES };
	for (const [k, v] of Object.entries(data.severities ?? {})) {
		if (!TONES.has(v)) fail(`$.severities.${k}`, `must be one of ${[...TONES].join(", ")}`);
		toneMap[k.toLowerCase()] = v;
	}
	const tone = sev => toneMap[String(sev).toLowerCase()] ?? "info";
	const sevOrder = Object.keys(data.severities ?? {}).map(s => s.toLowerCase());
	const sevRank = s => { const i = sevOrder.indexOf(s.toLowerCase()); return i === -1 ? Object.keys(DEFAULT_TONES).indexOf(s.toLowerCase()) + 100 : i; };

	// Markdown subset: fenced code, `code`, **bold**, [text](url), #123 issue refs, "- " / "1. " lists, blank-line paragraphs.
	const inline = s => String(s).split(/(`[^`\n]+`)/).map(part => {
		if (part.startsWith("`") && part.endsWith("`") && part.length > 1) return `<code>${esc(part.slice(1, -1))}</code>`;
		// Input is escaped first, so quotes and brackets in a URL are already entities and cannot leave the href.
		// Each link is held as a placeholder so the #123 step cannot rewrite text inside it.
		const links = [];
		let h = esc(part.replace(/\u0000/g, ""))
			.replace(/\*\*(.+?)\*\*/g, "<b>$1</b>")
			.replace(/\[([^\]]+)\]\(((?:https?:\/\/|#|\.{0,2}\/)[^)\s]*)\)/g, (_, t, u) => `\u0000${links.push(`<a href="${u}">${t}</a>`) - 1}\u0000`);
		if (repo) h = h.replace(/(^|[\s(,;\/])#(\d+)\b/g, (_, p, n) => `${p}<a href="${issueUrl(n)}">#${n}</a>`);
		return h.replace(/\u0000(\d+)\u0000/g, (_, i) => links[i]);
	}).join("");
	const block = s => {
		const out = [];
		String(s).split(/^```[^\n]*\n([\s\S]*?)^```[ \t]*$/m).forEach((part, i) => {
			if (i % 2) { out.push(`<pre><code>${esc(part.replace(/\n$/, ""))}</code></pre>`); return; }
			for (const para of part.split(/\n\s*\n/)) {
				const lines = para.split("\n").filter(l => l.trim());
				if (!lines.length) continue;
				const ul = lines.every(l => /^\s*[-*] /.test(l)), ol = lines.every(l => /^\s*\d+[.)] /.test(l));
				if (ul || ol) {
					const tag = ul ? "ul" : "ol";
					out.push(`<${tag}>${lines.map(l => `<li>${inline(l.replace(/^\s*(?:[-*]|\d+[.)]) /, ""))}</li>`).join("")}</${tag}>`);
				} else out.push(`<p>${inline(lines.join(" "))}</p>`);
			}
		});
		return out.join("\n");
	};
	// Table cells and short values: drop the <p> wrapper when the value is one paragraph.
	const cell = s => { const h = block(s); return /^<p>(?:(?!<p>)[\s\S])*<\/p>$/.test(h) ? h.slice(3, -4) : h; };
	const plain = s => String(s).replace(/\*\*(.+?)\*\*/g, "$1");

	const allFindings = [];
	let counter = 0;
	const sectionHtml = [];
	const toc = [];

	const findingCard = (f, path, open) => {
		str(f.title, `${path}.title`);
		const sev = str(f.severity, `${path}.severity`);
		const st = f.status;
		if (st !== undefined && !STATUS[st]) fail(`${path}.status`, `must be one of ${Object.keys(STATUS).join(", ")}`);
		const issues = f.issues === undefined ? [] : arr(f.issues, `${path}.issues`);
		issues.forEach((n, i) => { if (!Number.isInteger(n)) fail(`${path}.issues[${i}]`, "must be an integer issue number"); });
		const tags = f.tags === undefined ? [] : arr(f.tags, `${path}.tags`).map(String);
		const where = f.where === undefined ? [] : (Array.isArray(f.where) ? f.where : [f.where]).map(String);
		const fields = f.fields ?? {};
		if (typeof fields !== "object" || Array.isArray(fields)) fail(`${path}.fields`, 'must be an object like {"Problem": "...", "Fix": "..."}');
		const num = f.id ?? String(++counter);
		allFindings.push({ ...f, num, issues, tags, where });

		const issueLinks = issues.map(n => repo ? `<a href="${issueUrl(n)}">#${n}</a>` : `#${n}`).join(", ");
		const stTag = st ? `<span class="tag st-${st}">${STATUS[st].tag}${issueLinks ? ` · ${issueLinks}` : ""}</span>` : "";
		const tagHtml = tags.map(t => `<span class="tag">${esc(t)}</span>`).join("");
		const meta = [];
		if (where.length) meta.push(`<b>Where:</b> ${where.map(w => `<code>${esc(w)}</code>`).join(", ")}`);
		if (f.foundBy) meta.push(`<b>Found by:</b> ${inline(f.foundBy)}`);
		const parts = [];
		if (meta.length) parts.push(`<p class="meta">${meta.join("<br>")}</p>`);
		if (f.gap) parts.push(`<div class="gap"><b>Gap vs issue:</b> ${cell(f.gap)}</div>`);
		for (const [label, value] of Object.entries(fields)) {
			if (value === undefined || value === null || value === "") continue;
			parts.push(`<h4>${esc(label)}</h4>${block(value)}`);
		}
		if (f.validator) parts.push(`<div class="val"><b>Validator:</b> ${cell(f.validator)}</div>`);
		if (f.prompt) {
			const text = f.prompt === true ? autoPrompt(f, where, fields) : str(f.prompt, `${path}.prompt`);
			parts.push(`<details class="prompt"><summary>🤖 AI fix prompt</summary><pre>${esc(text)}</pre><button type="button">Copy</button></details>`);
		}
		return `<details class="card ${tone(sev)}" data-sev="${esc(sev)}" data-st="${st ?? ""}" data-tags="${esc(tags.join("|"))}"${open ? " open" : ""}>
<summary><span class="num">${esc(num)}</span><span class="sev ${tone(sev)}">${esc(sev)}</span>${stTag}<span class="t">${inline(f.title)}</span>${tagHtml}</summary>
<div class="body">
${parts.join("\n")}
</div></details>`;
	};

	const autoPrompt = (f, where, fields) => {
		const lines = [`Fix "${plain(f.title)}"${where.length ? ` in ${where[0]}` : ""}.`, ""];
		if (where.length) lines.push(`Locations: ${where.join("; ")}`, "");
		if (f.gap) lines.push(`Gap vs issue: ${plain(f.gap)}`, "");
		for (const [label, value] of Object.entries(fields)) if (value) lines.push(`${label}:${String(value).includes("\n") ? "\n" : " "}${plain(value)}`, "");
		lines.push(data.promptFooter ?? "Add a regression test that fails before the fix and passes after it. The repo checks must pass.");
		return lines.join("\n");
	};

	const findingsSection = (s, path) => {
		const items = arr(s.items, `${path}.items`);
		const cards = items.map((f, i) => findingCard(f, `${path}.items[${i}]`, s.open === true));
		if (s.filters === false || items.length < 2) return cards.join("\n");
		const sevs = [...new Set(items.map(f => f.severity))].sort((a, b) => sevRank(a) - sevRank(b));
		const sts = Object.keys(STATUS).filter(k => items.some(f => f.status === k));
		const tags = [...new Set(items.flatMap(f => f.tags ?? []).map(String))].sort();
		const opt = (v, l, sel) => `<option value="${esc(v)}"${sel ? " selected" : ""}>${esc(l)}</option>`;
		const controls = [`<select class="f-sev" aria-label="Severity">${opt("", "All severities")}${sevs.map(v => opt(v, v)).join("")}</select>`];
		if (sts.length) {
			const def = s.defaultStatus ?? "";
			controls.push(`<select class="f-st" aria-label="Issue status">${opt("", "All issue status", def === "")}${sts.map(k => opt(k, STATUS[k].label, def === k)).join("")}${sts.includes("tracked") ? opt("untracked", "New + partial", def === "untracked") : ""}</select>`);
		}
		if (tags.length) controls.push(`<select class="f-tag" aria-label="Tag">${opt("", "All tags")}${tags.map(t => opt(t, t)).join("")}</select>`);
		controls.push(`<input class="f-q" type="search" placeholder="Search text…" size="22" aria-label="Search">`,
			`<button type="button" class="f-open">Expand</button><button type="button" class="f-close">Collapse</button>`,
			`<span class="f-cnt lede"></span>`);
		return `<div data-findings><div class="filters">${controls.join("\n")}</div>\n${cards.join("\n")}</div>`;
	};

	const crosscheckSection = (s) => {
		const groups = [
			["tracked", "Already tracked (drop from new work)", false],
			["partial", "Partial (add the gap to the existing issue)", true],
			["new", "New (no open issue)", false],
		];
		const ref = f => repo ? f.issues.map(n => `<a href="${issueUrl(n)}">#${n}</a>`).join(", ") : f.issues.map(n => `#${n}`).join(", ");
		const out = [];
		for (const [st, heading, withGap] of groups) {
			const rows = allFindings.filter(f => f.status === st).sort((a, b) => sevRank(a.severity) - sevRank(b.severity));
			if (!rows.length) continue;
			const head = ["#", "Finding", "Severity", ...(st === "new" ? [] : ["Issue"]), ...(withGap ? ["What the issue does not say"] : [])];
			out.push(`<h3>${esc(heading)} · ${rows.length}</h3><table><thead><tr>${head.map(h => `<th>${h}</th>`).join("")}</tr></thead><tbody>${rows.map(f =>
				`<tr><td>${esc(f.num)}</td><td>${inline(f.title)}</td><td><span class="sev ${tone(f.severity)}">${esc(f.severity)}</span></td>${st === "new" ? "" : `<td>${ref(f)}</td>`}${withGap ? `<td>${f.gap ? cell(f.gap) : ""}</td>` : ""}</tr>`).join("")}</tbody></table>`);
		}
		if (s.unmatched) out.push(`<p class="lede">Open issues with no match in this review: ${inline(s.unmatched)}</p>`);
		return out.join("\n");
	};

	const renderers = {
		prose: (s, p) => block(str(s.body, `${p}.body`)),
		list: (s, p) => { const tag = s.ordered ? "ol" : "ul"; return `<${tag}>${arr(s.items, `${p}.items`).map(i => `<li>${cell(i)}</li>`).join("")}</${tag}>`; },
		table: (s, p) => {
			const cols = arr(s.columns, `${p}.columns`);
			const rows = arr(s.rows, `${p}.rows`);
			rows.forEach((r, i) => { if (!Array.isArray(r) || r.length !== cols.length) fail(`${p}.rows[${i}]`, `must be an array of ${cols.length} cells`); });
			return `<table><thead><tr>${cols.map(c => `<th>${inline(c)}</th>`).join("")}</tr></thead><tbody>${rows.map(r => `<tr>${r.map(c => `<td>${cell(c ?? "")}</td>`).join("")}</tr>`).join("")}</tbody></table>`;
		},
		findings: findingsSection,
		crosscheck: crosscheckSection,
	};

	// Render findings first so crosscheck sections (anywhere in the report) see every finding.
	const sections = arr(data.sections ?? [], "$.sections");
	const bodies = sections.map((s, i) => {
		const p = `$.sections[${i}]`;
		if (!renderers[s?.type]) fail(`${p}.type`, `must be one of ${Object.keys(renderers).join(", ")}`);
		return s.type === "crosscheck" ? null : renderers[s.type](s, p);
	});
	sections.forEach((s, i) => {
		if (s.type === "crosscheck") bodies[i] = renderers.crosscheck(s, `$.sections[${i}]`);
		const id = s.id ?? slug(s.title ?? s.type);
		if (s.title) toc.push(`<li><a href="#${esc(id)}">${inline(s.title)}</a></li>`);
		const intro = s.intro ? `<p class="lede">${inline(s.intro)}</p>` : "";
		sectionHtml.push(`<section id="${esc(id)}">${s.title ? `<h2>${inline(s.title)}</h2>` : ""}${intro}\n${bodies[i]}\n</section>`);
	});

	const head = [`<header><h1>${inline(title)}</h1>`];
	if (data.lede) head.push(`<p class="lede">${inline(data.lede)}</p>`);
	if (data.verdict) {
		const v = data.verdict;
		const level = v.level ?? "info";
		if (!VERDICTS.has(level)) fail("$.verdict.level", `must be one of ${[...VERDICTS].join(", ")}`);
		const icon = { fail: "❌", warn: "⚠️", pass: "✅", info: "ℹ️" }[level];
		head.push(`<div class="verdict ${level}"><p><b>${icon} ${inline(str(v.label, "$.verdict.label"))}.</b></p>${v.text ? block(v.text) : ""}</div>`);
	}
	if (data.stats) {
		head.push(`<div class="stats">${arr(data.stats, "$.stats").map((s, i) => {
			if (s.tone !== undefined && !TONES.has(s.tone) && s.tone !== "ok") fail(`$.stats[${i}].tone`, "must be crit, high, med, low, info or ok");
			return `<div class="stat ${s.tone ?? ""}"><b>${esc(s.value)}</b>${inline(s.label)}</div>`;
		}).join("")}</div>`);
	}
	head.push("</header>");
	if (data.toc && toc.length) head.push(`<nav class="toc"><h2>Contents</h2><ul>${toc.join("")}</ul></nav>`);
	const foot = data.footer ? `<footer>${block(data.footer)}</footer>` : "";

	const template = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "..", "assets", "template.html"), "utf8");
	return template
		.replace("{{TITLE}}", () => esc(plain(title).replace(/`/g, "")))
		.replace("{{BODY}}", () => [...head, ...sectionHtml, foot].join("\n"));
}

const args = process.argv.slice(2);
const openIt = args.includes("--open");
const [input, outArg] = args.filter(a => a !== "--open");
if (!input) {
	console.error("Usage: node render.mjs <data.json|-> [out.html] [--open]");
	process.exit(2);
}
let data;
try {
	data = JSON.parse(readFileSync(input === "-" ? 0 : input, "utf8"));
} catch (e) {
	console.error(`Cannot read JSON from ${input}: ${e.message}`);
	process.exit(1);
}
let html;
try {
	html = render(data);
} catch (e) {
	console.error(`Invalid report data: ${e.message}`);
	process.exit(1);
}
const out = outArg ?? join(process.env.TMPDIR || tmpdir(), `${slug(data.title)}-${Date.now()}.html`);
writeFileSync(out, html);
console.log(out);
if (openIt) {
	const cmd = process.platform === "darwin" ? "open" : process.platform === "win32" ? "explorer" : "xdg-open";
	spawn(cmd, [out], { stdio: "ignore", detached: true }).unref();
}
