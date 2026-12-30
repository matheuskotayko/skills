# Changelog

Notable changes to this repo, newest first. The repo is versioned as a whole with
[SemVer](https://semver.org) git tags, and skills are not versioned individually. A major
version means a skill was renamed or removed, or a script's config or output changed
incompatibly. A minor version means a new skill or feature. A patch version means a fix.

## [Unreleased]

## [2.0.0] - 2026-12-30

Major version because `quality-gate` can block setups that passed before: read its entries under
Changed before you update. Update `secret-scan` too: in 1.0.0, `--git` could report a clean history
it had not read.

### Added
- `SECURITY.md`: how to report a vulnerability in private, and what counts as one here.
- `project-readme` skill: professional README for any project, with the `readme-facts.mjs` fact collector.
- `quality-gate`: `securityIgnore` leaves an `npm audit` advisory with no published fix out of the count, with a required reason and end date.
- `quality-gate`, protection against a PR that changes its own ruler:
  - `collect` and `check` take `--base=<ref>` and read the config and baseline from the target branch.
  - `guard` command and workflow: changing the baseline, config, gate or CI turns the check red. Working alone (default), a person merges that PR; in strict mode it blocks until someone in `rulerApprovers` approves. Other PRs need no approval.
  - `suppressions` and `skippedTests` metrics, on by default in the `full` preset (`skippedTests` also looks inside a test folder listed in `exclude`), and a warning for deleted test files.
- `quality-gate`, security of the project's own code:
  - `code` command: a new Semgrep finding blocks the PR, an old one is only listed, and an incomplete analysis blocks. Exceptions go in `codeIgnore`, with a reason and an end date.
  - CI recipe with pinned Semgrep and rules, and with `secret-scan`.
- `quality-gate`: `root` accepts a list of folders.
- `quality-gate` reads Python and Ruby reports: `coverage json`, ruff and rubocop.
- `secret-scan`: `secret-scan:ignore` in a comment skips a reviewed false positive. `quality-gate` counts it in `suppressions`.
- `scripts/code-security-test.mjs` measures detection and false positives with real Semgrep, on this and older versions.
- `scripts/gate-bypass-test.mjs` tries the known ways around the gate. It takes a path, to compare versions.
- `self-pentest`: a target sheet, what to ask before each kind of request, a ledger to undo what the test created, and a rule that keeps tokens and personal data out of the report.
- `self-pentest`: a control request before calling an attack held, an access matrix (`pentest-map.mjs --roles=`), and how to measure the layers below the first one that refuses.
- `self-pentest`: a scope choice (full system or a slice such as the auth core), OWASP Top 10:2025 coverage, and frontend and infrastructure checks.
- `scripts/route-map-test.mjs` measures `pentest-map.mjs` on labeled route files, apart from its selftest. It takes a path, to compare versions.
- `agent-context`: `context-audit.mjs` reports instruction files and docs with their size, `AGENTS.md` files that Claude Code skips because of a `CLAUDE.md` or `CLAUDE.local.md`, broken links and imports, docs nothing leads to, and lines repeated across files. It lists files through git, so it doesn't walk `node_modules`.

### Changed
- `secret-scan`: the history purge step says to back up first, that every clone must be made again, and that forks and open pull requests keep the secret.
- `project-readme`: asks before running a command that changes things outside the project.
- `agent-context`: `AGENTS.md` alone is the default, and pointer files are for listed exceptions. It asks for an OK on the list of files before deleting any. It no longer says that nothing reads `.agents/skills/`: Codex and Antigravity do, and the skill root now follows the tools the team runs.
- `self-pentest`: `pentest-map.mjs` reads each route with its own annotations, middleware and handler:
  - It no longer calls an open route guarded because of its neighbour's guard, a comment or a similar name, and it finds routes it used to miss (no path, multi-line, chained, renamed routers, blueprints, Kotlin, Next.js).
  - The authz column is now **found**, **unclear**, **none** or **public**, with the guard next to it, and the report opens with what it could not read.
  - It refuses to replace an existing report without `--force`, and exits 1 when it finds no route.
- `self-pentest`: production is allowed when the user chooses it, with a sandbox recommended first. The agent confirms the target before the first request and asks before bulk or flooding tests. The examples no longer drop a table, run a third-party script or read cloud credentials.
- `quality-gate`:
  - **Can block setups that passed before:** an active metric with a baseline value and no report now fails `check`. A metric measured in a separate job (mutation, benchmark) must leave the main config's `metrics`.
  - **Can block setups that passed before:** a coverage, lint or `npm audit` report in an unknown format stops `collect` with exit 2. Before, it counted as 0, so a failed `npm audit` looked like no vulnerabilities and an unread coverage could become a baseline of 0. That coverage baseline rises by itself on the next `update`; a `lint` or `complexity` baseline of 0 taken from ruff has to be removed by hand, or the real count blocks.
  - The `advance-baseline` recipe opens its PR with a GitHub App token and auto-merges it once the required checks pass. It no longer marks checks green by itself. Existing setups need the App described in `REFERENCE.md` §3.
  - Babysitting asks before each push and resolves only threads opened by bots.
  - madge and oxlint are pinned to an exact version, and the examples use the version in the project's lockfile.

### Fixed
- `secret-scan --git` no longer reports a clean history it never read. Outside a git repo, on a shallow clone, or on a history over 256 MB it exits 2 with the reason and writes no report. Before, it said "No secrets found" and exited 0.
- `quality-gate`:
  - `update` leaves `baseline.json` untouched when no metric changed.
  - `oxlint-report.mjs` fails when oxlint can't run, instead of reporting 0 violations.
  - In the CI recipe, a PR that changes the ruler is also judged by its own, so a stricter one can't break main after the merge.
  - `dependencies` counts circular dependencies. Before, finding a cycle made madge exit 1 and the metric was dropped, so the gate never saw one.
- `secret-scan`: the script no longer reports its own test strings when copied into a project, and no longer skips files with accents in the name.
- `self-pentest` fix recipes: the balance transfer stops when the debit changes no row, and the SSRF guard connects to the address it checked and checks each redirect.

## [1.0.0] - 2026-11-11

First tagged release. Everything below is included.

### Changed
- Renamed skills to descriptive names: `marclou-review` became `landing-review`, `pentest-me` became `self-pentest`, `brag-me` became `brag-doc`, `profile-me` became `career-profile`, and `organize-agent-context` became `agent-context`. Reinstall with the new names.
- `SKILL.md` line cap raised from 100 to 120.
- README restructured around why, how it works, and everyday use.
- `agent-context`: the `CLAUDE.md` pointer is now optional, since Claude Code reads `AGENTS.md` natively when no `CLAUDE.md` exists.

### Added
- `quality-gate`:
  - `tolerances` noise bands for coverage and duplication.
  - Multi-module coverage and lint reports.
  - `securityBlockLevel: "high"`.
  - `duplicationFormats` and `duplicationIgnore`.
  - `osv-gate.mjs`, a vulnerability gate for any stack.
  - `oxlint-report.mjs`.
  - A rewritten CI workflow.
- `scripts/lint-skills.mjs` enforces the house rules. CI runs it and every script's `--selftest`.
- MIT license.

### Removed
- `grill-while-coding` skill.
- `write-a-skill` skill. Its standard now lives in `AGENTS.md`.
- Root `CLAUDE.md` pointer. Claude Code reads `AGENTS.md` directly.

## Before 1.0.0

### 2026-10

**Added**
- `agent-context`: numbered invariants with what guarantees each one, task-to-doc routing, an upkeep protocol, and a pruning step.

**Fixed**
- `agent-context`: audit block hung under zsh on empty results.

### 2026-09

**Added**
- `agent-context` skill.
- `AGENTS.md` as the canonical agent instruction file.

**Fixed**
- `career-profile`: channel count, an interview script, and the rule for unsourced numbers.

**Changed**
- GitHub username is now `matheuskotayko`.

### 2026-08

**Added**
- `quality-gate`:
  - Cyclomatic complexity and circular dependency metrics.
  - Mutation score.
  - Benchmark metric with a symmetric tolerance band.
  - Baseline/Current/Δ PR summary table.
  - `--preset=lite|full`, which replaced the separate `quality-gate-lite` skill.
- `self-pentest`: attack-surface mapper script, six more vectors (12 total), and a static-audit mode.
- `secret-scan` skill.
- `brag-doc` skill.
- `career-profile` skill.

### 2026-07

**Added**
- `landing-review` skill.
- `self-pentest` skill.
- `quality-gate` skill.
- `write-a-skill` and `grill-while-coding` skills (since removed).

[Unreleased]: https://github.com/matheuskotayko/skills/compare/v2.0.0...HEAD
[2.0.0]: https://github.com/matheuskotayko/skills/compare/v1.0.0...v2.0.0
[1.0.0]: https://github.com/matheuskotayko/skills/releases/tag/v1.0.0
