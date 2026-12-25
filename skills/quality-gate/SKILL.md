---
name: quality-gate
description: Set up a ratchet-style quality gate where a PR may add code but may never regress any metric (coverage, duplication, lint, large files, vulnerabilities, code security), plus an AI babysitting loop that drives the PR to green. Use when the user wants a quality gate, a metrics baseline, a ratchet/no-regression CI check, to stop coverage or duplication getting worse, or to babysit PRs to passing.
---

# Quality Gate

## Quick start

A ratchet: freeze the current metrics as a baseline, then block any PR that makes one worse.

1. **Baseline** — run `collect` on the current tree and commit the result as `baseline.json`.
2. **On every PR** — CI runs `collect` + `check` against the **target branch's** `baseline.json` and config (`--base`), so the PR can't bring its own ruler.
3. **Gate** — `check` exits `1` and posts a Markdown summary if any metric regressed; the merge is blocked.
4. **Ratchet** — on merge to main, `update` advances the baseline to any improved values, locking the gain.

Script + config: [scripts/quality-gate.mjs](scripts/quality-gate.mjs). Recipes, CI workflow, and the babysitting playbook: [REFERENCE.md](REFERENCE.md).

## The golden rule (ratchet)

**A PR can add code, but it can never make a metric worse — no exception, no justification.** A metric may only hold or improve. The gate tracks these, each with a fixed direction:

| Metric | Regresses when | Blocks merge? |
|---|---|---|
| Test coverage | drops (beyond `tolerances.coverage`, if set) | yes |
| Duplication (jscpd) | rises (beyond `tolerances.duplication`, if set) | yes |
| Lint violations | rises | yes |
| Large files (over line limit) | count rises | yes |
| Cyclomatic complexity (functions over limit) | count rises | yes |
| Circular dependencies | count rises | yes |
| Mutation score (killed mutants %) | drops | yes |
| Suppressions (`eslint-disable`, `@ts-ignore`, `@SuppressWarnings`…) | count rises | yes |
| Skipped tests (`it.skip`, `.only`, `@Disabled`…) | count rises | yes |
| Benchmark (per named bench) | slows beyond the tolerance band | yes |
| Vulnerabilities (`npm audit`) | any `critical` (or `high` with `securityBlockLevel: "high"`) | critical blocks, high warns by default |
| Vulnerabilities, any stack (`osv-gate`, pass/fail outside the ratchet) | any CVSS ≥ 7 or unscored | yes |
| Security of the code itself (Semgrep, pass/fail outside the ratchet) | new finding, WARNING+ severity and MEDIUM+ confidence | yes |
| Secrets (`secret-scan`, pass/fail) | any | yes |

A metric with no report is recorded as `null`. If it is on and had a baseline value, the gate **blocks** and names the missing report: hiding a signal is not a way through. If it had none, the first real value is recorded unjudged (see below).

**The ruler is protected.** Changing the baseline, the config, the gate scripts or the CI turns the `guard` check red. Ordinary PRs never need an approval. Working alone (default), a red `guard` means a person reviews and merges that PR; in a team it can block until someone else approves. Setup and known limits in [REFERENCE.md](REFERENCE.md) §3a.

A metric turned on for the first time enters the baseline on `update` without being judged — turning a metric on never fails the PR that does it.

**Benchmark is tolerant by default** — CI timing is noisy, so it's judged by percent change against a symmetric band (default ±10%), which also keeps a lucky-fast run from ratcheting the baseline. Coverage and duplication can opt into an absolute-point band via `tolerances` for the same reason. See [REFERENCE.md](REFERENCE.md).

E2E and regression tests aren't metrics — they pass or fail. They run as separate required CI jobs, not in the baseline; see [REFERENCE.md](REFERENCE.md) §3b.

## Babysitting

After opening a PR, the agent drives it to green instead of waiting on a human: watch CI, read reviewer/gate comments, apply the fix, ask the user before each push, resolve the threads opened by bots, repeat until the gate passes and checks are green. Threads opened by people are theirs to resolve. It never touches the ruler (baseline, config, gate, CI), suppresses a finding, or skips or deletes a test to pass, and never force-merges. If the user asks it to merge, it merges only with **every** check green; a red `guard` goes to the user. Full `gh` playbook in [REFERENCE.md](REFERENCE.md).

## Setup

Copy [scripts/qualitygate.config.example.json](scripts/qualitygate.config.example.json) to `qualitygate.config.json`, point `reports.*` at the files your stack already produces (jest/jacoco/coverage.py coverage, eslint/checkstyle/ruff/rubocop, npm audit), set `maxFileLines`, and turn metrics on/off in `metrics`. Per-stack collection commands are in [REFERENCE.md](REFERENCE.md).

**Lite or full.** Pick how much runs with `--preset`:

```bash
node quality-gate.mjs collect --preset=lite   # the five fundamentals
node quality-gate.mjs collect --preset=full   # everything (default)
```

`lite` = coverage, duplication, lint, large files, vulnerabilities — adoptable with no extra tooling. `full` adds complexity, dependencies, mutation, benchmarks, suppressions, and skipped tests. Start lite on a legacy project and graduate; the `baseline.json` carries over. Mutation and benchmarks are slow — give them their own CI job and add them last. An explicit `metrics` list in the config always overrides the preset.
