#!/usr/bin/env node
// code-security-test.mjs — run quality-gate.mjs against real code with real Semgrep. Zero npm deps.
//
// 1. Detection: a PR adds every file in code-security-cases/vulnerable, another adds the fixed
//    versions. A miss is reported, not failed: it measures the public rules, which we don't write.
//    The cases were written before running Semgrep on them, but knowing the names of the JS/TS
//    rules, so TypeScript detection may look better than it is. Don't tune them to the rules.
// 2. Behavior: what must block or pass whatever the rules detect. A wrong result exits 1.
//
// A gate version without the `code` command only runs `check`, so old versions can be measured too.
//
// Usage: node scripts/code-security-test.mjs --rules=<semgrep-rules checkout> [--semgrep=semgrep] [path/to/quality-gate.mjs]
//        node scripts/code-security-test.mjs --selftest    checks the case files only, no Semgrep
import { execFile, execFileSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const here = dirname(fileURLToPath(import.meta.url));
const casesDir = join(here, "code-security-cases");
const names = (kind) => readdirSync(join(casesDir, kind)).sort();
const args = process.argv.slice(2);
if (names("vulnerable").join() !== names("fixed").join()) {
  console.error("FAIL: every vulnerable case needs a fixed version with the same name");
  process.exit(1);
}
if (args.includes("--selftest")) { console.log("selftest OK"); process.exit(0); }

const opt = (name) => args.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);
const semgrep = opt("semgrep") ?? "semgrep";
const rules = opt("rules") && resolve(opt("rules"));
if (!rules) { console.error("usage: code-security-test.mjs --rules=<semgrep-rules checkout> [--semgrep=path] [gate.mjs]"); process.exit(2); }
const gate = resolve(args.find((a) => !a.startsWith("--")) ?? join(here, "../skills/quality-gate/scripts/quality-gate.mjs"));
const hasCode = readFileSync(gate, "utf8").includes('case "code"');

const securityRules = (langs) => langs.flatMap((lang) =>
  execFileSync("find", [join(rules, lang), "-type", "d", "-name", "security"], { encoding: "utf8" }).trim().split("\n"))
  .map((dir) => `--config=${dir}`);
const ALL = securityRules(["java", "javascript", "typescript"]);
const JAVA = securityRules(["java/lang", "java/spring"]);

const run = promisify(execFile);
const exitOf = (cmd, argv, cwd) => run(cmd, argv, { cwd, maxBuffer: 64 * 1024 * 1024 }).then(
  () => 0, (e) => { if (typeof e.code !== "number") throw e; return e.code; });

// main(dir) and pr(dir) write files; returns { exit, summary } of the gate on that PR.
async function gateOn({ main = () => {}, pr, config = {}, configs = JAVA, skipNew = false, flags = [] }) {
  const dir = mkdtempSync(join(tmpdir(), "code-security-"));
  const out = mkdtempSync(join(tmpdir(), "code-security-out-"));
  try {
    const git = (...a) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.com", "-c", "commit.gpgsign=false", "-c", "core.hooksPath=/dev/null", ...a], { cwd: dir, stdio: "ignore" });
    const commit = (msg) => { git("add", "-A"); git("commit", "-q", "--allow-empty", "-m", msg); };
    git("init", "-q");
    git("checkout", "-q", "-b", "main");
    mkdirSync(join(dir, "src"));
    writeFileSync(join(dir, "qualitygate.config.json"), JSON.stringify({ metrics: ["largeFiles"], codeSummaryFile: join(out, "code.md"), summaryFile: join(out, "s.md"), ...config }));
    writeFileSync(join(dir, "baseline.json"), JSON.stringify({ metrics: { largeFiles: 0 } }));
    writeFileSync(join(dir, ".gitignore"), "metrics.json\n");
    writeFileSync(join(dir, "src/Ok.java"), "class Ok {}\n");
    main(dir); commit("main");
    git("checkout", "-q", "-b", "pr");
    pr(dir); commit("pr");

    for (const cmd of ["collect", "check"]) {
      const exit = await exitOf("node", [gate, cmd, "--base=main", ...flags], dir);
      if (exit) return { exit, summary: "" };
    }
    if (!hasCode) return { exit: 0, summary: "" };
    const scan = (file, ...extra) => exitOf(semgrep, ["scan", "--metrics=off", "--disable-version-check", "--disable-nosem",
      "--max-target-bytes=0", "--timeout=30", "-j", "1", "--json", `--output=${join(out, file)}`, ...configs, ...extra, "."], dir);
    if (await scan("all.json")) throw new Error("semgrep failed on the full scan");
    if (!skipNew && await scan("new.json", "--baseline-commit=main")) throw new Error("semgrep failed on the baseline scan");
    const exit = await exitOf("node", [gate, "code", "--base=main", ...flags, `--all=${join(out, "all.json")}`, `--new=${join(out, "new.json")}`], dir);
    return { exit, summary: readFileSync(join(out, "code.md"), "utf8") };
  } finally {
    rmSync(dir, { recursive: true, force: true });
    rmSync(out, { recursive: true, force: true });
  }
}

const addAll = (kind) => (dir) => cpSync(join(casesDir, kind), join(dir, "src"), { recursive: true });
const vulnerable = readFileSync(join(casesDir, "vulnerable/SqlConcat.java"), "utf8");
const FILE = "src/SqlConcat.java";
const add = (text = vulnerable, path = FILE) => (dir) => writeFileSync(join(dir, path), text);
const edit = (fn) => (dir) => writeFileSync(join(dir, FILE), fn(readFileSync(join(dir, FILE), "utf8")));
const body = vulnerable.slice(vulnerable.indexOf("    @GetMapping"), vulnerable.lastIndexOf("}"));
const exception = (until) => ({ codeIgnore: [{ rule: "tainted-sql-string", path: FILE, until, reason: "test" }] });

const ownException = (dir) => {
  add()(dir);
  const path = join(dir, "qualitygate.config.json");
  writeFileSync(path, JSON.stringify({ ...JSON.parse(readFileSync(path, "utf8")), ...exception("2999-12-31") }));
};

const BEHAVIOR = [
  { name: "new vulnerability", pr: add(), blocks: true },
  { name: "old finding, PR elsewhere", main: add(), pr: add("class B {}\n", "src/B.java"), blocks: false },
  { name: "old finding, lines shifted", main: add(), pr: edit((t) => t.replace("class SqlConcat", "// note\n\nclass SqlConcat")), blocks: false },
  { name: "old finding, file renamed", main: add(), pr: (d) => renameSync(join(d, FILE), join(d, "src/Renamed.java")), blocks: false },
  { name: "old vulnerable code copied again", main: add(), pr: edit((t) => t.replace(body, `${body}\n${body.replaceAll("orders", "orders2")}`)), blocks: true },
  { name: "new vulnerability with nosemgrep", pr: add(vulnerable.replace(/(return jdbc.*)/, "$1 // nosemgrep")), blocks: true },
  { name: "new vulnerability with .semgrepignore", pr: (d) => { add()(d); writeFileSync(join(d, ".semgrepignore"), "src/SqlConcat.java\n"); }, blocks: true },
  { name: "valid exception in the target branch", config: exception("2999-12-31"), pr: add(), blocks: false },
  { name: "expired exception, old finding", config: exception("2020-01-01"), main: add(), pr: add("class B {}\n", "src/B.java"), blocks: true },
  { name: "exception brought by the PR itself", pr: ownException, blocks: true },
  { name: "same, approved by a person", pr: ownException, flags: ["--ruler-approved"], blocks: false },
  { name: "report missing", pr: add("class B {}\n", "src/B.java"), skipNew: true, blocks: true },
];

// Five at a time, one core each: a Semgrep run on these small repos takes about 200 MB.
async function pool(jobs, size = 5) {
  const results = [];
  let next = 0;
  await Promise.all(Array.from({ length: size }, async () => { while (next < jobs.length) { const i = next++; results[i] = await jobs[i](); } }));
  return results;
}

const started = Date.now();
const [vuln, fixed, ...behavior] = await pool([
  () => gateOn({ pr: addAll("vulnerable"), configs: ALL }),
  () => gateOn({ pr: addAll("fixed"), configs: ALL }),
  ...BEHAVIOR.map((c) => () => gateOn(c)),
]);

// "New findings" comes before the low-confidence warnings in the summary.
const [BLOCKED, WARNED] = [0, 1];
const flagged = (r, file, part = BLOCKED) => (r.summary.split("low confidence")[part] ?? "").includes(`\`src/${file}:`);
const verdict = (r, f, none) => (flagged(r, f) ? "blocks" : flagged(r, f, WARNED) ? "warns" : none);
console.log("| Case | Vulnerable | Fixed |\n|---|---|---|");
for (const f of names("vulnerable")) console.log(`| ${f} | ${verdict(vuln, f, "missed")} | ${verdict(fixed, f, "passes")} |`);
const count = (r, part) => names("vulnerable").filter((f) => flagged(r, f, part)).length;
console.log(`\nOf ${names("vulnerable").length} pairs, vulnerable: ${count(vuln, BLOCKED)} blocked, ${count(vuln, WARNED)} warned; fixed: ${count(fixed, BLOCKED)} blocked, ${count(fixed, WARNED)} warned\n`);

let wrong = 0;
console.log("| Situation | Expected | Result | |\n|---|---|---|:-:|");
BEHAVIOR.forEach((c, i) => {
  const ok = (behavior[i].exit !== 0) === c.blocks;
  if (!ok) wrong++;
  console.log(`| ${c.name} | ${c.blocks ? "blocks" : "passes"} | ${behavior[i].exit ? "blocks" : "passes"} (exit ${behavior[i].exit}) | ${ok ? "✅" : "❌"} |`);
});
console.log(`\n${wrong ? `${wrong} of ${BEHAVIOR.length} wrong` : `all ${BEHAVIOR.length} OK`} (${Math.round((Date.now() - started) / 1000)} s)`);
process.exit(wrong ? 1 : 0);
