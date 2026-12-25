#!/usr/bin/env node
// context-audit.mjs — read-only audit of a repo's AI-agent instruction files and docs.
// Zero dependencies, Node >= 18, ESM. Lists files through git, so it never walks
// node_modules or build output; outside git it skips those folders by name.
//
//   node context-audit.mjs [--root=.]
//   node context-audit.mjs --selftest

import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join, posix } from "node:path";
import assert from "node:assert";

export const MAX_LINES = 200;
export const MAX_BYTES = 24_000; // smallest documented per-file limit (Antigravity)
export const MAX_CHAIN = 32 * 1024; // Codex default for all AGENTS.md from the root down

const SKIP = /(^|\/)(node_modules|vendor|third_party|\.git|worktrees)\//;
const SKIP_OUTSIDE_GIT = /(^|\/)(\.venv|venv|dist|build|target)\/$/; // git already leaves these out
const INSTRUCTION = new RegExp([
  String.raw`(^|/)(AGENTS(\.override)?|CLAUDE(\.local)?|GEMINI)\.md$`,
  String.raw`(^|/)\.(cursorrules|windsurfrules)$`,
  String.raw`(^|/)\.github/(copilot-instructions\.md|instructions/.+\.md)$`,
  String.raw`(^|/)\.(cursor|claude|agents|windsurf)/rules/.+\.mdc?$`,
].join("|"));

// --- pure helpers (--selftest) ----------------------------------------------

export const isInstruction = (p) => !SKIP.test(p) && INSTRUCTION.test(p);
export const isDoc = (p) => !SKIP.test(p) && /(^|\/)docs\/.+\.md$/i.test(p);

// Markdown with fenced blocks, HTML comments and inline code blanked, line numbers kept.
export function prose(md) {
  let fence = null;
  const lines = md.split(/\r?\n/).map((line) => {
    const m = /^\s*(?:>\s*)*(`{3,}|~{3,})(.*)$/.exec(line);
    if (fence) {
      if (m && m[1][0] === fence[0] && m[1].length >= fence.length && !m[2].trim()) fence = null;
      return "";
    }
    if (m) { fence = m[1]; return ""; }
    return line.replace(/(`+)(?!`).*?[^`]\1(?!`)/g, "");
  });
  return lines.join("\n").replace(/<!--[\s\S]*?-->/g, (c) => c.replace(/[^\n]/g, ""));
}

// Bare `@path` tokens, which Claude Code expands as imports. E-mail addresses don't match.
export function imports(md) {
  return prose(md).split("\n").flatMap((l, i) =>
    [...l.matchAll(/(?:^|\s)@([\w~./][^\s,;:)]*)/g)].map((m) => ({ line: i + 1, target: m[1].replace(/\.$/, "") })));
}

// Relative link targets, without anchor or title. URLs and in-page anchors are left out.
export function links(md) {
  const re = /\]\(\s*<?([^)\s>]+)>?[^)]*\)|^\s*\[[^\]]+\]:\s*<?([^\s>]+)>?/g;
  return prose(md).split("\n").flatMap((l, i) =>
    [...l.matchAll(re)].map((m) => ({ line: i + 1, target: (m[1] || m[2]).replace(/[#?].*$/, "") })))
    .filter((x) => x.target && !/^([a-z][a-z0-9+.-]*:|\/\/)/i.test(x.target))
    .map((x) => { try { return { ...x, target: decodeURIComponent(x.target) }; } catch { return x; } });
}

// Path a link in `from` points at, relative to the audited root.
export const resolveFrom = (from, target) =>
  posix.normalize(target.startsWith("/") ? target.slice(1) : posix.join(posix.dirname(from), target));

// AGENTS.md files that Claude Code skips: a CLAUDE file beside them does not import them.
export function hiddenAgents(files) {
  return Object.keys(files).filter((p) => posix.basename(p) === "AGENTS.md").flatMap((p) => {
    const dir = posix.dirname(p);
    const beside = ["CLAUDE.md", ".claude/CLAUDE.md", "CLAUDE.local.md"].map((n) => posix.join(dir, n)).filter((n) => n in files);
    const reaches = (n) => files[n] === files[p] || imports(files[n]).some((x) => resolveFrom(n, x.target) === p);
    return beside.length && !beside.some(reaches) ? [{ file: p, by: beside }] : [];
  });
}

// Docs no entry file leads to, by link or by a written path, directly or through another doc.
export function orphans(files, docs) {
  const seen = new Set();
  const queue = Object.keys(files).filter((p) => !docs.includes(p));
  while (queue.length) {
    const from = queue.pop();
    const linked = new Set(links(files[from]).map((x) => resolveFrom(from, x.target)));
    const dir = posix.dirname(from);
    for (const d of docs) {
      if (seen.has(d) || d === from) continue;
      const written = [d, posix.relative(dir, d)].some((s) => s.includes("/") && files[from].includes(s));
      if (linked.has(d) || written) { seen.add(d); queue.push(d); }
    }
  }
  return docs.filter((d) => !seen.has(d));
}

// The same long line in two files: a rule or fact kept in two places.
export function duplicates(files, min = 80) {
  const where = new Map();
  for (const [p, md] of Object.entries(files)) {
    for (const l of new Set(md.split(/\r?\n/).map((x) => x.trim()).filter((x) => x.length >= min && !/^[|\-\s:]+$/.test(x)))) {
      where.set(l, [...(where.get(l) || []), p]);
    }
  }
  return [...where].filter(([, ps]) => ps.length > 1).map(([text, ps]) => ({ text, files: ps }));
}

// Size of the AGENTS.md chain from the root down to each directory.
export function chains(files) {
  const agents = Object.keys(files).filter((p) => posix.basename(p) === "AGENTS.md");
  const above = (a, b) => posix.dirname(a) === "." || `${posix.dirname(b)}/`.startsWith(`${posix.dirname(a)}/`);
  return agents.map((p) => ({ file: p, bytes: agents.filter((a) => above(a, p)).reduce((n, a) => n + Buffer.byteLength(files[a]), 0) }));
}

// --- repo reading -----------------------------------------------------------

const git = (root, ...args) =>
  execFileSync("git", ["-C", root, ...args], { encoding: "utf8", maxBuffer: 1 << 28, stdio: ["ignore", "pipe", "ignore"] }).split("\0").filter(Boolean);

function walk(root, dir = "") {
  return readdirSync(join(root, dir), { withFileTypes: true }).flatMap((e) => {
    const p = posix.join(dir, e.name);
    if (e.isDirectory()) return SKIP.test(`${p}/`) || SKIP_OUTSIDE_GIT.test(`${p}/`) ? [] : walk(root, p);
    return [p];
  });
}

export function listFiles(root) {
  let inGit = true;
  try { git(root, "rev-parse", "--is-inside-work-tree"); } catch { inGit = false; }
  if (!inGit) return walk(root);
  // Ignored files matter: a git-ignored CLAUDE.local.md still hides AGENTS.md. --directory
  // keeps git out of ignored folders such as node_modules; .claude/ is then read by hand.
  const listed = [...git(root, "ls-files", "-z", "-co", "--exclude-standard"),
    ...git(root, "ls-files", "-z", "-oi", "--exclude-standard", "--directory")];
  const claude = existsSync(join(root, ".claude/CLAUDE.md")) ? [".claude/CLAUDE.md"] : [];
  const rules = existsSync(join(root, ".claude/rules")) ? walk(root, ".claude/rules") : [];
  return [...new Set([...listed, ...claude, ...rules])];
}

function report(root) {
  const isFile = (p) => { try { return statSync(join(root, p)).isFile(); } catch { return false; } };
  const read = (ps) => Object.fromEntries(ps.filter(isFile).sort().map((p) => [p, readFileSync(join(root, p), "utf8")]));
  const all = listFiles(root);
  const instructions = read(all.filter(isInstruction));
  const docs = read(all.filter(isDoc));
  const entry = read(all.filter((p) => !SKIP.test(p) && !isDoc(p) && /(^|\/)(README|SKILL|DESIGN|CONTRIBUTING)\.md$/i.test(p)));
  const context = { ...instructions, ...docs };
  const section = (title, rows) => console.log(`\n## ${title}: ${rows.length}${rows.map((r) => `\n- ${r}`).join("")}`);

  const size = (md) => ({ lines: md ? md.replace(/\n$/, "").split("\n").length : 0, bytes: Buffer.byteLength(md) });
  section("Instruction files", Object.entries(instructions).map(([p, md]) => {
    const s = size(md);
    const over = [s.lines > MAX_LINES && `over ${MAX_LINES} lines`, s.bytes > MAX_BYTES && `over ${MAX_BYTES} bytes`].filter(Boolean);
    return `${p}: ${s.lines} lines, ${s.bytes} bytes${over.length ? ` (${over.join(", ")})` : ""}`;
  }));
  section("Docs", Object.entries(docs).map(([p, md]) => `${p}: ${size(md).lines} lines`));
  section("AGENTS.md that Claude Code does not read directly", hiddenAgents(instructions).map((h) => `${h.file}, hidden by ${h.by.join(", ")} with no @AGENTS.md import`));
  section(`AGENTS.md chain over ${MAX_CHAIN} bytes`, chains(instructions).filter((c) => c.bytes > MAX_CHAIN).map((c) => `${c.file}: ${c.bytes} bytes from the root down`));
  section("Bare @ in AGENTS.md, or an import with no target", Object.entries(instructions).flatMap(([p, md]) => imports(md)
    .filter((x) => /^AGENTS/.test(posix.basename(p)) || (!/^[~/]/.test(x.target) && !existsSync(join(root, resolveFrom(p, x.target)))))
    .map((x) => `${p}:${x.line} @${x.target}`)));
  section("Broken relative links", Object.entries(context).flatMap(([p, md]) => links(md)
    .filter((x) => !existsSync(join(root, resolveFrom(p, x.target)))).map((x) => `${p}:${x.line} ${x.target}`)));
  section("Docs that no instruction file, README or skill leads to", orphans({ ...entry, ...context }, Object.keys(docs)));
  section("Same line in more than one file", duplicates(context).map((d) => `${d.files.join(", ")}: ${d.text.slice(0, 90)}`));
}

function selftest() {
  assert.ok(["AGENTS.md", "a/AGENTS.override.md", "CLAUDE.local.md", "GEMINI.md", ".cursorrules", ".cursor/rules/x.mdc",
    ".github/instructions/a.instructions.md", ".github/copilot-instructions.md", ".agents/rules/x.md"].every(isInstruction));
  assert.ok(!["node_modules/x/AGENTS.md", "vendor/x/CLAUDE.md", ".claude/worktrees/a/AGENTS.md", "MYAGENTS.md"].some(isInstruction));
  assert.ok(isDoc("backend/docs/a/b.md") && isDoc("docs/build/x.md") && !isDoc("docs.md"));

  const md = "Use `@Valid` and @docs/x.md\n```java\n@Entity\n```\nmail a@b.co\n~~~~\n~~~\n@no\n~~~~\n<!-- @hidden\n-->\n@last.md.";
  assert.deepEqual(imports(md), [{ line: 1, target: "docs/x.md" }, { line: 12, target: "last.md" }]);
  assert.deepEqual(links("[a](docs/a.md#x) [`b`](<b.md> \"t\") [u](https://x.y) [h](#h) `[c](c.md)`\n[r]: ../r%20s.md").map((x) => x.target),
    ["docs/a.md", "b.md", "../r s.md"]);
  assert.equal(resolveFrom("backend/docs/a.md", "../AGENTS.md"), "backend/AGENTS.md");
  assert.equal(resolveFrom("backend/docs/a.md", "/docs/x.md"), "docs/x.md");

  assert.deepEqual(hiddenAgents({ "AGENTS.md": "r", "CLAUDE.local.md": "mine", "b/AGENTS.md": "x" }), [{ file: "AGENTS.md", by: ["CLAUDE.local.md"] }]);
  assert.deepEqual(hiddenAgents({ "AGENTS.md": "r", "CLAUDE.md": "@AGENTS.md", "CLAUDE.local.md": "mine" }), []);
  assert.deepEqual(hiddenAgents({ "AGENTS.md": "r", ".claude/CLAUDE.md": "@../AGENTS.md" }), []);
  assert.deepEqual(hiddenAgents({ "AGENTS.md": "same", "CLAUDE.md": "same" }), [], "symlink or copy");

  const files = { "AGENTS.md": "[a](docs/a.md)", "docs/a.md": "see `docs/b.md`", "docs/b.md": "", "docs/c.md": "[self](c.md)" };
  assert.deepEqual(orphans(files, ["docs/a.md", "docs/b.md", "docs/c.md"]), ["docs/c.md"]);
  const long = "x".repeat(80);
  assert.deepEqual(duplicates({ a: long, b: `  ${long}\n`, c: "short" }), [{ text: long, files: ["a", "b"] }]);
  assert.deepEqual(chains({ "AGENTS.md": "12", "api/AGENTS.md": "345", "api2/AGENTS.md": "6" }).map((c) => c.bytes), [2, 5, 3]);
  console.log("selftest OK");
}

const arg = (k) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3);
if (process.argv.includes("--selftest")) selftest();
else if (process.argv[1]?.endsWith("context-audit.mjs")) {
  const root = arg("root") || ".";
  if (!existsSync(root) || !statSync(root).isDirectory()) { console.error(`not a directory: ${root}`); process.exit(2); }
  report(root);
}
