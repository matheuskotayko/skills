#!/usr/bin/env node
// route-map-test.mjs — measure self-pentest's pentest-map.mjs on labeled route files. Zero npm deps.
//
// Each file in route-map-cases/ lists its routes in comments, `expect: METHOD path open|guarded`, as the framework
// really runs them. A file mounted under a prefix set in another file says so with `mount: /prefix`: the map can't
// see that prefix, so it is added to the reported paths before comparing, and counted. They were written before this version of the map ran on them, from route shapes seen in
// open-source projects, and are kept apart from the map's own --selftest cases. The map's author still wrote them,
// so read the numbers as a regression check, not as an unbiased accuracy figure.
//
// An open route reported as guarded hides a flaw from the pentest: that exits 1. Everything else is reported.
//
// Usage: node scripts/route-map-test.mjs [path/to/pentest-map.mjs]   pass an older copy to compare versions
//        node scripts/route-map-test.mjs --selftest                  the same run, on this repo's map
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const casesDir = join(here, "route-map-cases");
const arg = process.argv.slice(2).find((a) => !a.startsWith("--"));
const map = resolve(arg ?? join(here, "../skills/self-pentest/scripts/pentest-map.mjs"));

const files = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
  e.isDirectory() ? files(join(dir, e.name)) : [join(dir, e.name)]);

const mounts = Object.fromEntries(files(casesDir).flatMap((file) => {
  const m = /mount:\s*(\S+)/.exec(readFileSync(file, "utf8"));
  return m ? [[relative(casesDir, file), m[1]]] : [];
}));
const expected = files(casesDir).flatMap((file) =>
  [...readFileSync(file, "utf8").matchAll(/expect:\s*(\S+)\s+(\S+)\s+(open|guarded)\b/g)]
    .map(([, method, path, truth]) => ({ file: relative(casesDir, file), method, path, truth })));

// Rows of the map's route table, as { file, method, path, status }. Old versions print found/**none** only.
function runMap() {
  const out = mkdtempSync(join(tmpdir(), "route-map-"));
  try {
    try {
      execFileSync(process.execPath, [map, "map", `--root=${casesDir}`, `--out=${join(out, "map.md")}`], { stdio: "pipe" });
    } catch (e) {
      if (e.status !== 1) throw e; // 1 = no route found; the report still says so
    }
    return [...readFileSync(join(out, "map.md"), "utf8").matchAll(/^\| (\w+) \| `(.*?)` \| (.+?):\d+ \| \**(\w+)/gm)]
      .map(([, method, path, file, status]) => ({ method, file, status, path: mounts[file] ? mounts[file] + (path === "/" ? "" : path) : path }));
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
}


function judge(e, g) {
  if (!g) return "missing";
  if (e.truth === "open") return g.status === "found" ? "HIDDEN: open route reported as guarded" : "ok";
  if (g.status === "found") return "ok";
  return g.status === "unclear" ? "cautious: guarded route reported as unclear" : `false alarm: guarded route reported as ${g.status}`;
}

const got = runMap();
const used = new Set();
const results = expected.map((e) => {
  const g = got.find((x, i) => !used.has(i) && x.file === e.file && x.method === e.method && x.path === e.path && used.add(i));
  return { ...e, got: g, verdict: judge(e, g) };
});
const extra = got.filter((_, i) => !used.has(i));

const count = (re) => results.filter((r) => re.test(r.verdict)).length;
console.log(`pentest-map: ${relative(process.cwd(), map) || map}`);
console.log(`${expected.length} labeled routes (${results.filter((r) => r.truth === "open").length} open), ${got.length} reported`);
console.log(`  ok ${count(/^ok/)} | hidden ${count(/^HIDDEN/)} | false alarm ${count(/^false/)} | cautious ${count(/^cautious/)} | missing ${count(/^missing/)} | extra ${extra.length} | prefix added from \`mount:\` ${got.filter((g) => mounts[g.file]).length}`);
for (const r of results.filter((x) => x.verdict !== "ok")) console.log(`  ${r.verdict} — ${r.method} ${r.path} (${r.file})`);
for (const g of extra) console.log(`  extra — ${g.method} ${g.path} (${g.file}, ${g.status})`);

if (!expected.length) { console.error("FAIL: no `expect:` line in route-map-cases"); process.exit(1); }
if (count(/^HIDDEN/)) process.exit(1);
