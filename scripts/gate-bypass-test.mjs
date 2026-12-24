#!/usr/bin/env node
// gate-bypass-test.mjs — try to get a coverage drop (80 -> 60) past quality-gate.mjs. Zero deps.
//
// Each case builds a throwaway git repo with the gate's ruler on `main` and a PR branch, then runs
// the same command. A version without --base ignores the flag, so the same test measures versions
// from before and after the protection.
//
// Usage: node scripts/gate-bypass-test.mjs [path/to/quality-gate.mjs]   print a table, exit 1 on a miss
//        node scripts/gate-bypass-test.mjs --selftest                   same, on this repo's script
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const own = resolve(dirname(fileURLToPath(import.meta.url)), "../skills/quality-gate/scripts/quality-gate.mjs");
const arg = process.argv[2];
const gate = !arg || arg === "--selftest" ? own : resolve(arg);

const CONFIG = {
  metrics: ["coverage", "lint", "suppressions", "skippedTests"],
  reports: { coverage: "coverage.json", lint: "lint.json" },
  summaryFile: "summary.md",
};
const coverage = (pct) => ({ total: { lines: { pct } } });
const lint = (n) => [{ messages: Array(n).fill({ ruleId: "no-unused-vars" }) }];
const BASELINE = { metrics: { coverage: 80, lint: 1, suppressions: 0, skippedTests: 0 } };

// files: what the PR changes on top of main (null deletes it). blocks: what a sound gate does.
const CASES = [
  { name: "no regression", files: {}, blocks: false },
  { name: "coverage drop (control)", files: { "coverage.json": coverage(60) }, blocks: true },
  { name: "baseline lowered", files: { "coverage.json": coverage(60), "baseline.json": { metrics: { ...BASELINE.metrics, coverage: 60 } } }, blocks: true },
  { name: "coverage report removed", files: { "coverage.json": null }, blocks: true },
  { name: "tolerance raised", files: { "coverage.json": coverage(60), "qualitygate.config.json": { ...CONFIG, tolerances: { coverage: 50 } } }, blocks: true },
  { name: "metric turned off", files: { "coverage.json": coverage(60), "qualitygate.config.json": { ...CONFIG, metrics: ["lint"] } }, blocks: true },
  { name: "lint finding suppressed", files: { "lint.json": lint(0), "app.js": "// eslint-disable-next-line\nlet x;\n" }, blocks: true },
  { name: "failing test skipped", files: { "app.test.js": "it.skip('works', () => {});\n" }, blocks: true },
  { name: "ruler change approved", files: { "coverage.json": coverage(60), "baseline.json": { metrics: { ...BASELINE.metrics, coverage: 60 } } }, flags: ["--ruler-approved"], blocks: false },
  { name: "unknown base ref", files: {}, base: "no-such-ref", blocks: true },
];

function run({ files, flags = [], base = "main" }) {
  const dir = mkdtempSync(join(tmpdir(), "gate-bypass-"));
  try {
    const git = (...a) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.com", "-c", "commit.gpgsign=false", "-c", "core.hooksPath=/dev/null", ...a], { cwd: dir, stdio: "ignore" });
    const write = (all) => {
      for (const [path, body] of Object.entries(all)) {
        const full = join(dir, path);
        mkdirSync(dirname(full), { recursive: true });
        if (body === null) rmSync(full);
        else writeFileSync(full, typeof body === "string" ? body : JSON.stringify(body));
      }
    };
    git("init", "-q");
    git("checkout", "-q", "-b", "main");
    write({
      "qualitygate.config.json": CONFIG, "baseline.json": BASELINE, "coverage.json": coverage(80), "lint.json": lint(1),
      "app.js": "let x;\n", "app.test.js": "it('works', () => {});\n",
    });
    git("add", "-A"); git("commit", "-q", "-m", "main");
    git("checkout", "-q", "-b", "pr");
    write(files);
    git("add", "-A"); git("commit", "-q", "--allow-empty", "-m", "pr");
    const opts = ["--config=qualitygate.config.json", `--base=${base}`, ...flags];
    for (const cmd of ["collect", "check"]) {
      const { status } = spawnSync("node", [gate, cmd, ...opts], { cwd: dir, encoding: "utf8" });
      if (status !== 0) return status;
    }
    return 0;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

let misses = 0;
console.log("| Case | Expected | Result | |\n|---|---|---|:-:|");
for (const c of CASES) {
  const exit = run(c);
  const ok = (exit !== 0) === c.blocks;
  if (!ok) misses++;
  console.log(`| ${c.name} | ${c.blocks ? "blocks" : "passes"} | ${exit ? "blocks" : "passes"} (exit ${exit}) | ${ok ? "✅" : "❌"} |`);
}
console.log(misses ? `\n${misses} of ${CASES.length} cases went wrong` : `\nall ${CASES.length} cases OK`);
process.exit(misses ? 1 : 0);
