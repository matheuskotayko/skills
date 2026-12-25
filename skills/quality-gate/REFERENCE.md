# Quality Gate — Reference

The ratchet method is stack-agnostic — the comparator only reads numbers. What differs per stack is **collection**: how you produce the coverage / lint / audit reports the script reads. Recipes below cover Node and Java/Maven; jscpd and large-file counting are built into the script and work on any language.

---

## 1. `baseline.json` schema

`collect` writes `metrics.json` in this shape; committing it (via `update` or by hand) makes it the `baseline.json`.

```json
{
  "updatedAt": "2026-07-31T00:00:00.000Z",
  "metrics": {
    "coverage": 7,
    "duplication": 2.2,
    "lint": 483,
    "largeFiles": 19,
    "complexity": 12,
    "dependencies": 3,
    "mutation": 60,
    "suppressions": 14,
    "skippedTests": 2,
    "benchmark": { "parseInvoice": 1.2, "renderTable": 45 },
    "security": { "critical": 0, "high": 0 }
  }
}
```

Directions are fixed in the script, not the file: `coverage` and `mutation` higher-is-better; `duplication`, `lint`, `largeFiles`, `complexity`, `dependencies` lower-is-better; `security.critical` blocks, `security.high` warns; `benchmark` is per-named-bench, lower-is-better (time per op) within a tolerance band. `complexity` is the count of functions over the cyclomatic limit; `dependencies` is the count of circular dependency cycles; `mutation` is the mutation score % (killed / valid mutants). `suppressions` and `skippedTests` are lower-is-better counts. An active metric that has a baseline and comes back `null` (no report found) blocks; without a baseline it is skipped. `security` counts are recorded once, only to mark the metric as in use.

**Lite or full.** One engine; how much runs is a choice. `--preset=lite` enables the five fundamentals (coverage, duplication, lint, largeFiles, security); `--preset=full` (the default) adds complexity, dependencies, mutation, suppressions, skippedTests, and benchmark. `qualitygate.lite.config.example.json` is the same lite set as a committed config. Resolution order: an explicit `metrics` list in the config > `--preset` > full. Start lite on a legacy project, graduate as it matures — mutation last (slow, and only meaningful with a solid suite).

---

## 2. Collection per stack

The script collects `duplication` (jscpd), `largeFiles` (line count), `suppressions` and `skippedTests` (text search), and `dependencies` (madge) itself. For `coverage`, `lint`, `complexity`, `mutation`, and `security` it reads a report file whose path you set in `reports.*`. Generate those reports before running `collect`.

`reports.coverage` and `reports.lint` also accept a **list of paths** — one report per module in a multi-module build (Maven modules, monorepo packages). Missing files are skipped; jacoco CSVs are summed by instruction count and jest and coverage.py summaries by covered/total lines, so a big module weighs more than a small one (don't mix formats in one list); lint counts are summed.

`complexity` reuses the **lint report** — turn the cyclomatic rule on so violations land there. In eslint: `"complexity": ["warn", 10]` in your config (the script counts messages whose `ruleId` matches `complexityRule`, default `"complexity"`). In checkstyle: the `CyclomaticComplexity` module (the script counts `<error>` whose `source` mentions `Cyclomatic`). ruff (`C901`) and rubocop (`Metrics/CyclomaticComplexity`) are recognized without `complexityRule`. When `complexity` is active, those violations are **not** also counted by `lint` — otherwise one complex function would regress two metrics, and turning the rule on would regress lint by the whole backlog.

`duplication` runs jscpd over every format it knows (markdown, json, xml…), so editing docs would move the code-duplication number. Restrict it with `duplicationFormats` (jscpd format names, e.g. `["typescript", "java"]` — not extensions) and exclude paths with `duplicationIgnore` (globs; jscpd ignores `exclude` and `.jscpdignore` here). `dependencies` uses madge, which only reads `.js` by default: a TS project needs a `.madgerc` with `{"fileExtensions": ["ts", "tsx"]}`, or it reports 0 cycles silently. jscpd, madge and oxlint are pinned to an exact version so a release can't shift the baseline under you.

`tolerances` (e.g. `{"duplication": 0.3, "coverage": 0.15}`) gives percentage metrics an **absolute-point** noise band: a change inside it is neither a regression nor an improvement, so the baseline still only advances on genuine improvement. Leave it unset for exact comparison.

`dependencies` runs madge (`--circular --json <root>`) and counts the cycles — JS/TS only; it degrades to `null` elsewhere.

`benchmark` reads a bench report set in `reports.benchmark` and tracks **each named benchmark separately** (a single total would hide which one regressed and would shift whenever a bench is added). It understands JMH (`-rf json`), `vitest bench --outputJson`, tinybench results, and a plain `{"name": number}` object. Values are **time per op, lower is better**; if your tool reports throughput (ops/sec), set `"benchmarkHigherIsBetter": true`.

Because CI timing is noisy, benchmark is judged by **percent change against a tolerance band** (`benchmarkTolerance`, default `10`) — not exactly like the other metrics. The band is symmetric: a change inside it is treated as noise in **both** directions, so an in-band speedup does not advance the baseline. That asymmetry matters — ratcheting to a lucky-fast run would make every ordinary run afterwards read as a regression and the gate would eat itself. A benchmark with no baseline entry is adopted on `update`, never failed. Run it in its **own CI job** (like mutation) so it isn't competing for CPU with the rest of the pipeline; a self-hosted/pinned runner can take the tolerance down to ~3%.

`mutation` reads a mutation-testing report set in `reports.mutation`: a stryker `.json` (score = killed+timeout / killed+timeout+survived+nocoverage) or a pitest `.xml` (score = detected / total). **Run it in its own slow CI job**, not on every push — mutation reruns the suite once per mutant. A job of its own needs its own config and folder (so its own `baseline.json`), with only that metric in `metrics`; leave the metric out of the main config, or the main job blocks because its report is missing. The same goes for `benchmark`. Add it only when the suite is strong; a high score over weak tests is noise.

`suppressions` counts comments and annotations that silence a tool (eslint, oxlint, biome, TypeScript, Java `@SuppressWarnings`, NOSONAR, PMD, Checkstyle, noqa, mypy, pylint, rubocop, semgrep, coverage ignores). `skippedTests` counts tests that exist but don't run (`.skip`, `.only`, `.todo`, `xit`, `@Disabled`, `@Ignore`, `pytest.mark.skip`). Both search the text of the `includeExt` files outside `exclude`, so a mention inside a string counts too; that is a constant offset, not a problem for a ratchet.

### Node

`npm exec --no --` runs the version your lockfile installed and fails if it is missing, instead of downloading the latest one.

```bash
# coverage → coverage/coverage-summary.json  (reports.coverage)
npm exec --no -- jest --coverage --coverageReporters=json-summary
# or vitest: npm exec --no -- vitest run --coverage  (coverage.reporter: ['json-summary'])

# lint (+ complexity) → reports/eslint.json  (reports.lint)
# enable "complexity": ["warn", 10] in eslint config so complexity violations are counted
npm exec --no -- eslint . -f json -o reports/eslint.json || true   # || true: don't abort collect on lint errors
# or oxlint: node oxlint-report.mjs reports/oxlint.json  (scripts/oxlint-report.mjs converts to eslint's shape)
#   set "complexityRule": "eslint(complexity)" and enable complexity in .oxlintrc.json

# security → reports/npm-audit.json  (reports.audit)
npm audit --json > reports/npm-audit.json || true

# dependencies: collected automatically with madge — no report file needed

# mutation (slow — own job) → reports/mutation/mutation.json  (reports.mutation)
npm exec --no -- stryker run   # configure stryker's json reporter to reports/mutation/mutation.json

# benchmark (own job) → reports/bench.json  (reports.benchmark)
npm exec --no -- vitest bench --outputJson=reports/bench.json     # or a tinybench script writing its results
```

### Java / Maven

```bash
# coverage → jacoco CSV  (reports.coverage: "target/site/jacoco/jacoco.csv")
mvn -B test jacoco:report

# lint (+ complexity) → checkstyle XML  (reports.lint: "target/checkstyle-result.xml")
# enable the CyclomaticComplexity module in checkstyle.xml so complexity is counted
mvn -B checkstyle:checkstyle

# mutation (slow — own job) → target/pit-reports/mutations.xml  (reports.mutation)
mvn -B org.pitest:pitest-maven:mutationCoverage -Dpit.reportFormats=XML

# benchmark (own job) → reports/bench.json  (reports.benchmark)
mvn -B jmh:benchmark -Djmh.rf=json -Djmh.rff=reports/bench.json
```

Point `reports.coverage` at a `.json` (jest summary) or `.csv` (jacoco); `reports.lint` at `.json` (eslint) or `.xml` (checkstyle); `reports.mutation` at a stryker `.json` or pitest `.xml`. Python and Ruby reports are below. A coverage, lint or audit report in an unknown format stops `collect` with exit 2 and the file name, instead of counting as 0. The `security` metric is npm-audit-only; on non-Node projects drop `"security"` from `metrics` and use `osv-gate` below.

### Ignoring an `npm audit` advisory — `securityIgnore`

With `securityBlockLevel: "high"`, a vulnerability with no published fix blocks every PR. `securityIgnore` leaves that advisory out of the count for a limited time:

```json
"securityIgnore": [
  {
    "advisory": "GHSA-xxxx-xxxx-xxxx",
    "until": "2026-06-30",
    "reason": "No fixed version published; only reached through a dev dependency."
  }
]
```

All three fields are required, and `until` is `YYYY-MM-DD`, inclusive. An entry that is incomplete or past its date ignores nothing, so the vulnerability blocks again. A package leaves the count only if every advisory behind it is ignored. Adding an entry is a human decision: the agent proposes it and asks.

### Vulnerabilities on any stack — `osv-gate`

[osv-scanner](https://google.github.io/osv-scanner/) reads lockfiles and SBOMs for npm, Maven, Gradle, pip, Go, Cargo and more, but exits non-zero on *any* finding. [`scripts/osv-gate.mjs`](scripts/osv-gate.mjs) applies a severity cut to its JSON report: **CVSS ≥ 7 (or unscored) blocks**, lower only warns. It's a pass/fail step, not a ratcheted metric — a known-vulnerable dependency must go, not merely "not get worse".

```bash
# lockfile-based stacks (npm, pip, Go, Cargo, Gradle lockfile…)
osv-scanner scan -r . --format json > osv.json || true    # || true: osv-gate decides the cut
node osv-gate.mjs osv.json            # --min=9.0 to block only critical

# Maven (no lockfile): scan a production SBOM instead of pom.xml — scanning the pom tries to
# resolve your own SNAPSHOT modules from Maven Central and stops
mvn -B org.cyclonedx:cyclonedx-maven-plugin:2.9.1:makeAggregateBom \
  -DincludeTestScope=false -DincludeProvidedScope=false -DoutputFormat=json -DoutputName=bom
osv-scanner scan -L target/bom.json --format json > osv.json || true
node osv-gate.mjs osv.json
```

Justified exceptions to `osv-gate` go in `osv-scanner.toml` (`[[IgnoredVulns]]` with `reason` and `ignoreUntil`), passed via `--config`; osv-scanner drops them from the report. In CI, download a pinned release and verify it against `osv-scanner_SHA256SUMS` before running it.

### Your own code — `code`

`npm audit` and `osv-gate` look at dependencies. [Semgrep](https://semgrep.dev) looks for vulnerable patterns in the code you write: injection, XXE, weak crypto. It runs twice, once on everything and once with `--baseline-commit`, which reports only what the PR adds. `quality-gate.mjs code` reads both reports:

- **New finding** → blocks. Pass/fail, outside the ratchet.
- **Finding already in the target branch** → listed in the summary, doesn't block. Moving lines or renaming the file doesn't make it new.
- **Analysis incomplete** → blocks: missing report, Semgrep error, timeout, or a changed source file (`codeExt`, default Java/JS/TS) that wasn't analyzed.

Only `security` rules of severity WARNING or above count, and confidence MEDIUM or above blocks. A new finding of LOW confidence shows as a warning; `"codeMinConfidence": "LOW"` makes it block too. The CI recipe is in §3.

**Exceptions** go in the config, never in the code (`--disable-nosem` ignores `nosemgrep` comments, and `suppressions` counts them):

```json
"codeIgnore": [
  {
    "rule": "formatted-sql-string",
    "path": "src/main/java/demo/CountAdapter.java",
    "until": "2026-06-30",
    "reason": "The concatenated names are constants; no user input reaches the query."
  }
]
```

All four fields are required and `path` is exact. An entry covers every finding of that rule in that file. Once it expires the finding blocks again, even if it is old by then. The config is part of the ruler (§3a): add the entry in a PR of its own, merge it, then update the PR that needs it.

**What to expect.** Measured with Semgrep 1.190.0, rules at `bcee624`, no rules of our own:

| Test set | Blocking at MEDIUM (default) | Blocking at LOW |
|---|---|---|
| 14 vulnerable files in `scripts/code-security-cases` of the skills repo (Spring, React, browser TS) | 7 blocked, 3 more warned | 10 blocked |
| The same 14, fixed | 0 blocked | 0 blocked |
| [OWASP Benchmark](https://github.com/OWASP-Benchmark/BenchmarkJava) 1.2, vulnerable / safe cases blocked | 68% / 39% | 88% / 42% |
| 24 real commits of a Spring + React system | 0 blocked | 2 blocked |

MEDIUM is the default because of the last row: each finding that isn't a real problem costs an exception in the config. LOW catches more; use it if you can afford that. The OWASP safe cases are built to fool static analysis, so ordinary code gives far fewer false positives.

**What it doesn't catch:**
- **IDOR and broken access control.** The code is valid; what's missing is a business rule ("this order belongs to this customer"). Cover it with authorization tests: user A asks for user B's resource and must get 403 or 404.
- **Mass assignment.** Binding a request to an entity looks like any other binding. Use a DTO with only the editable fields, and test that sending an extra one (`role`, `price`) changes nothing.
- Four of our 14 cases got no finding at all: `dangerouslySetInnerHTML`, a `javascript:` link, SSRF and path traversal, in the form we wrote them. `innerHTML`, `eval` and Java deserialization only warn by default. A green check doesn't mean the code is safe.
- Folders Semgrep skips by default, such as `build`, `dist`, `vendor`, `test` and `tests`. If your source has a package with one of the first three names, changing it blocks as "not analyzed" until the repo has its own `.semgrepignore`.
- Data that crosses files: the free engine follows it only inside one function.

**Licence:** the rules are under the [Semgrep Rules License](https://semgrep.dev/legal/rules-license), which allows internal business use and forbids redistributing them. Download them in CI, as the recipe does; don't copy them into your repo.

### Secrets — `secret-scan`

Copy `secret-scan.mjs` from the [secret-scan](../secret-scan/SKILL.md) skill next to the gate. Any secret in the tree blocks, new or old. Run it locally first and deal with what it finds, or every PR will block. To accept a fake value, put `secret-scan:ignore` and the reason in a comment on that line; `suppressions` counts it. It skips lines with words like `example` or `sample`, even if a real key is on them. History (`--git`) is left out of CI, since an old leak would block forever; run it by hand.

### Other stacks (Python/Ruby/…)

```bash
# Python: coverage.py → reports/coverage.json, ruff → reports/ruff.json (enable C901 for complexity)
coverage run -m pytest && coverage json -o reports/coverage.json
ruff check --output-format json -o reports/ruff.json . || true

# Ruby: rubocop → reports/rubocop.json (Metrics/CyclomaticComplexity is on by default)
rubocop --format json --out reports/rubocop.json || true
```

Any other tool works if its result is written in a format the script reads:

- **Lint:** checkstyle XML, which many linters can write.
- **Coverage:** the jest summary shape. For SimpleCov: `jq '{total:{lines:{pct:.result.line}}}' coverage/.last_run.json > reports/coverage.json`. With a list of reports, give `covered` and `total` instead of `pct`.

`duplication` works on any language jscpd knows. `largeFiles`, `suppressions` and `skippedTests` read only the `includeExt` files (default: JS, TS, Java, Python, Ruby), so add your extension there, such as `.go`.

---

## 3. CI workflow (GitHub Actions)

`.github/workflows/quality-gate.yml` — `check` on PRs, advance the ratchet after merge. Collection steps are the Node recipe; swap in your stack's (§2).

```yaml
name: quality-gate
on:
  # No `paths:` filter — a required check whose workflow never triggers leaves the PR waiting
  # forever. Skip work inside the job instead (`changes`): a skipped job counts as success.
  pull_request:
    branches: [main]
  push:
    branches: [main]

permissions:
  contents: read
  pull-requests: write   # PR comment, and reading the approvals

concurrency:
  group: ${{ github.workflow }}-${{ github.ref }}
  cancel-in-progress: ${{ github.event_name == 'pull_request' }}

jobs:
  # PR touching only docs skips the gate. In a monorepo, emit one output per area (backend,
  # frontend…) and gate each job on its own — touching the gate itself (script/config/baseline/
  # workflow) must trigger all of them.
  changes:
    runs-on: ubuntu-latest
    outputs:
      code: ${{ steps.filter.outputs.code }}
    steps:
      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1
        with: { fetch-depth: 2 }
      - id: filter
        run: |
          if [ "${{ github.event_name }}" != "pull_request" ]; then echo "code=true" >> "$GITHUB_OUTPUT"; exit 0; fi
          files=$(git diff --name-only HEAD^ HEAD | grep -vE '\.md$' || true)
          [ -n "$files" ] && echo "code=true" >> "$GITHUB_OUTPUT" || echo "code=false" >> "$GITHUB_OUTPUT"

  gate:
    needs: changes
    if: needs.changes.outputs.code == 'true'
    runs-on: ubuntu-latest
    steps:
      # Pin actions by commit SHA — a tag can be moved, a SHA can't. Keep the version comment so
      # Dependabot (package-ecosystem: github-actions) bumps both together.
      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1
        with: { fetch-depth: 2 }   # on a PR, HEAD^1 is the target branch
      - uses: actions/setup-node@949feb2413d6458794dcd2491c4babbbce0c15c1 # v7.1.0
        with: { node-version: 22, cache: npm }

      - run: npm ci
      - run: npm exec --no -- jest --coverage --coverageReporters=json-summary
      - run: npm exec --no -- eslint . -f json -o reports/eslint.json || true
      - run: npm audit --json > reports/npm-audit.json || true

      # A PR is judged by the target branch's script, config and baseline. Only when a person has
      # approved a change to them (§3a) does the PR's own copy count.
      - id: guard
        if: github.event_name == 'pull_request'
        env: { GH_TOKEN: "${{ github.token }}" }
        run: |
          git show HEAD^1:quality-gate.mjs > "$RUNNER_TEMP/gate.mjs" ||
            cp quality-gate.mjs "$RUNNER_TEMP/gate.mjs"   # this PR is the one adopting the gate
          # Only reports `approved` here; the block itself is the guard workflow's job.
          node "$RUNNER_TEMP/gate.mjs" guard --base=HEAD^1 || true
      - id: ruler
        env:
          EVENT: ${{ github.event_name }}
          APPROVED: ${{ steps.guard.outputs.approved }}
        run: |
          if [ "$EVENT" != pull_request ]; then
            cp quality-gate.mjs "$RUNNER_TEMP/gate.mjs"
          elif [ "$APPROVED" = true ]; then
            cp quality-gate.mjs "$RUNNER_TEMP/gate.mjs"
            echo "args=--base=HEAD^1 --ruler-approved" >> "$GITHUB_OUTPUT"
          else
            echo "args=--base=HEAD^1" >> "$GITHUB_OUTPUT"
          fi

      - run: node "$RUNNER_TEMP/gate.mjs" collect ${{ steps.ruler.outputs.args }}
      # hand the measured metrics to advance-baseline instead of rebuilding there
      - if: github.event_name == 'push'
        uses: actions/upload-artifact@cf430e030ddbb5b0abf93d22962f4752f3646cd9 # v7.0.2
        with: { name: metrics, path: metrics.json, retention-days: 1 }
      - run: node "$RUNNER_TEMP/gate.mjs" check ${{ steps.ruler.outputs.args }}   # exit 1 blocks the PR
      # A PR that changes the ruler must also pass its own. Otherwise a stricter ruler (a lower
      # limit, a new metric) gets in unmeasured and fails main and every PR after it.
      - if: github.event_name == 'pull_request' && steps.guard.outputs.approved != 'true'
        run: |
          git diff --quiet HEAD^1 HEAD -- qualitygate.config.json baseline.json quality-gate.mjs && exit 0
          node quality-gate.mjs collect
          node quality-gate.mjs check

      - if: always()
        run: cat quality-gate-summary.md >> "$GITHUB_STEP_SUMMARY"
      - if: always() && github.event_name == 'pull_request'
        env: { GH_TOKEN: "${{ github.token }}" }
        run: gh pr comment "${{ github.event.pull_request.number }}" --body-file quality-gate-summary.md

  # Security of the code itself (§2, "Your own code"). A job of its own, with no install or build:
  # nothing from the PR runs here, so the PR can't forge the report.
  code-security:
    needs: changes
    if: github.event_name == 'pull_request' && needs.changes.outputs.code == 'true'
    runs-on: ubuntu-latest
    timeout-minutes: 20
    steps:
      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1
        with: { fetch-depth: 2 }
      - uses: actions/setup-node@949feb2413d6458794dcd2491c4babbbce0c15c1 # v7.1.0
        with: { node-version: 22 }
      - name: Install Semgrep and its rules, both pinned
        env:
          SEMGREP_VERSION: 1.190.0
          RULES_COMMIT: bcee624f7732fd29d7fea9a3256a4aa9d3a9bbe3
        run: |
          pipx install "semgrep==$SEMGREP_VERSION"
          git init -q "$RUNNER_TEMP/rules"
          git -C "$RUNNER_TEMP/rules" fetch -q --depth 1 https://github.com/semgrep/semgrep-rules "$RULES_COMMIT"
          git -C "$RUNNER_TEMP/rules" checkout -q FETCH_HEAD
      # Same two steps as in `gate`: which script and config judge this PR.
      - id: guard
        env: { GH_TOKEN: "${{ github.token }}" }
        run: |
          git show HEAD^1:quality-gate.mjs > "$RUNNER_TEMP/gate.mjs" ||
            cp quality-gate.mjs "$RUNNER_TEMP/gate.mjs"
          node "$RUNNER_TEMP/gate.mjs" guard --base=HEAD^1 || true
      - id: ruler
        env:
          APPROVED: ${{ steps.guard.outputs.approved }}
        run: |
          if [ "$APPROVED" = true ]; then
            cp quality-gate.mjs "$RUNNER_TEMP/gate.mjs"
            echo "args=--base=HEAD^1 --ruler-approved" >> "$GITHUB_OUTPUT"
          else
            echo "args=--base=HEAD^1" >> "$GITHUB_OUTPUT"
          fi

      - name: Scan everything, then only what this PR adds
        run: |
          # only the languages you use, and only their security rules
          configs=$(find "$RUNNER_TEMP"/rules/{java,javascript,typescript} -type d -name security -printf '--config=%p ')
          scan() { # shellcheck disable=SC2086
            semgrep scan --metrics=off --disable-version-check --disable-nosem --max-target-bytes=0 \
              --timeout=30 --json $configs "$@" .
          }
          scan --output="$RUNNER_TEMP/all.json"
          scan --output="$RUNNER_TEMP/new.json" --baseline-commit="$(git rev-parse HEAD^1)"
      - run: node "$RUNNER_TEMP/gate.mjs" code ${{ steps.ruler.outputs.args }} --all="$RUNNER_TEMP/all.json" --new="$RUNNER_TEMP/new.json"
      - if: always()
        run: cat code-security-summary.md >> "$GITHUB_STEP_SUMMARY"

  # Doesn't depend on `changes`: a secret in a .md leaks just the same.
  secrets:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1
        with: { fetch-depth: 2 }
      - uses: actions/setup-node@949feb2413d6458794dcd2491c4babbbce0c15c1 # v7.1.0
        with: { node-version: 22 }
      - env: { EVENT: "${{ github.event_name }}" }
        run: |
          # on a PR, the target branch's copy: the PR can't loosen the patterns that judge it
          cp secret-scan.mjs "$RUNNER_TEMP/secret-scan.mjs"
          if [ "$EVENT" = pull_request ] && git cat-file -e HEAD^1:secret-scan.mjs; then
            git show HEAD^1:secret-scan.mjs > "$RUNNER_TEMP/secret-scan.mjs"
          fi
          node "$RUNNER_TEMP/secret-scan.mjs" scan --root=. --out="$RUNNER_TEMP/secret-scan.md"
      - if: always()
        run: cat "$RUNNER_TEMP/secret-scan.md" >> "$GITHUB_STEP_SUMMARY"

  # Protected main rejects a direct push, so the baseline advances through its own PR. It is opened
  # with a GitHub App token because a PR opened with GITHUB_TOKEN triggers no workflow: this way the
  # required checks really run on it, and auto-merge waits for them. Setup below.
  advance-baseline:
    needs: gate
    if: github.event_name == 'push'
    runs-on: ubuntu-latest
    environment: baseline    # holds the App key; restrict it to main
    permissions: {}          # everything goes through the App token
    concurrency:
      group: advance-baseline
      cancel-in-progress: false
    steps:
      - id: app
        uses: actions/create-github-app-token@acaece7d8da19e4b5d04e168913c70a76932682e # v3.5.0
        with:
          client-id: ${{ vars.BASELINE_APP_CLIENT_ID }}
          private-key: ${{ secrets.BASELINE_APP_PRIVATE_KEY }}
          permission-contents: write
          permission-pull-requests: write
      # Current main, not this run's commit: the baseline may have advanced since this run started.
      # The App token is what makes the push below trigger the checks.
      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1
        with: { ref: main, token: "${{ steps.app.outputs.token }}" }
      - uses: actions/setup-node@949feb2413d6458794dcd2491c4babbbce0c15c1 # v7.1.0
        with: { node-version: 22 }
      - uses: actions/download-artifact@9000827ccba6bdab643e8b6fd33ac0654aef8333 # v8.0.2
        with: { name: metrics }
      - run: node quality-gate.mjs update
      - env: { GH_TOKEN: "${{ steps.app.outputs.token }}" }
        run: |
          branch=ci/baseline
          # A baseline PR still open was measured on an older main: merging it could demand a value
          # main no longer has and block every PR. Deleting its branch closes it. Do this before the
          # diff check, so it also happens when there is nothing new to advance.
          if git ls-remote --exit-code --heads origin "$branch" >/dev/null; then
            git push origin --delete "$branch"
          fi
          git diff --quiet -- baseline.json && { echo "baseline unchanged"; exit 0; }
          git config user.name github-actions
          git config user.email github-actions@github.com
          git switch -c "$branch"
          git commit -m "chore(quality-gate): advance baseline" -- baseline.json
          git push origin "$branch"
          gh pr create --base main --head "$branch" --title "chore(quality-gate): advance baseline" \
            --body "Baseline advanced by run ${{ github.run_id }}."
          gh pr merge "$branch" --squash --auto
```

`check` on the PR compares against the target branch's `baseline.json`; `update` runs only after a merge to main, so a PR can never advance the ratchet on its own. Make `gate`, `code-security` and `secrets` **required status checks** in the branch ruleset so the block is enforced (`code-security` after the PR that adds it is merged: before that, the target branch's script may not have the `code` command); the `changes` job exists so that requirement never deadlocks a docs-only PR.

**Setup for `advance-baseline`** (once per repo). On a private repo, rulesets, environments and auto-merge depend on the GitHub plan; check that yours includes them.

1. Create a GitHub App (Settings → Developer settings → GitHub Apps) with repository permissions **Contents: write** and **Pull requests: write**, no webhook, and install it on this repo only.
2. Create an environment named `baseline`, limited to the `main` branch. Store the App's client ID there as the **variable** (not secret) `BASELINE_APP_CLIENT_ID` and a generated private key as the secret `BASELINE_APP_PRIVATE_KEY`. As a plain repository secret, any branch that edits a workflow could read the key.
3. Turn on **Allow auto-merge** (Settings → General).
4. Confirm `gate` is a required check on `main`, with **Require branches to be up to date before merging** on, so a baseline measured on an older `main` can't merge while the next run is still measuring. Without a required check, `--auto` merges right away with nothing verified.
5. Set `baselineBot` in the config to the App's login (`<app-slug>[bot]`), so the guard (§3a) lets its baseline PR through. Do it before turning the ruleset on.
6. Keep the App **off** the ruleset's bypass list, or its PR could skip the gate.

If the ruleset requires approvals, the baseline PR waits for a person like any other. If its checks fail (a noisy metric, for example), it stays open: re-run or investigate it, never mark a check green by hand. Merging it triggers this workflow once more; `update` then finds nothing to change and no new PR is opened.

**Monorepo:** one config + `baseline.json` per area (`frontend/qualitygate.config.json`…), one gate job per area (each a required check), each uploading its own metrics artifact; `advance-baseline` needs all of them, runs `update` per area and commits every baseline in one PR.

---

## 3a. Protecting the ruler

Reading the ruler from the target branch stops a PR from bringing its own. The `guard` check covers the other half: a PR that changes the ruler for the next ones needs a person to look at it. Every other PR passes `guard` by itself, with no approval.

**Pick a mode.** The only difference is whether `guard` is a required check:

| | Solo (default) | Strict |
|---|---|---|
| `guard` in the ruleset | not required | required |
| Ordinary PR | merge when green, you or the agent | same |
| PR that changes the ruler | `guard` is red as a warning; **you** review and merge | blocked until someone in `rulerApprovers` approves |
| Use it when | you work alone | there is a second person, or the agent has its own account |

GitHub doesn't let anyone approve their own PR, and an agent using your account is you. So strict mode locks out a person working alone. The price of solo mode: "the agent doesn't merge with `guard` red" is an instruction, not a lock.

In solo mode, change the ruler in a PR of its own, before the code that needs it: `gate` and `code-security` keep judging by the target branch, so a new exception or tolerance only counts once it is merged. Lowering `baseline.json` doesn't last: the next run on main measures again and raises it back. To accept a worse number, use `tolerances` or turn the metric off. Making the ruler stricter works the other way: the PR also has to pass its own ruler, so fix the code or record the new number in `baseline.json` in the same PR.

`.github/workflows/quality-gate-guard.yml`:

```yaml
name: quality-gate-guard
on:
  # pull_request_target runs this file from the default branch, so the PR can't edit the check that
  # judges it. It is only safe because the job never checks out or runs the PR's code: keep it so.
  pull_request_target:
    branches: [main]

permissions:
  contents: read
  pull-requests: read

jobs:
  guard:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1  (default branch)
        with: { persist-credentials: false }
      - uses: actions/setup-node@949feb2413d6458794dcd2491c4babbbce0c15c1 # v7.1.0
        with: { node-version: 22 }
      - env: { GH_TOKEN: "${{ github.token }}" }
        run: node quality-gate.mjs guard
```

**On a public repo, allow the event first.** GitHub blocks `pull_request_target` there by default, and `guard` ends in "startup failure" and never reports. Allow it for this file only:

```bash
gh api -X POST repos/<owner>/<repo>/actions/policies -H "X-GitHub-Api-Version: 2026-03-10" --input - <<'JSON'
{"name": "Allow pull_request_target in the guard only", "enforcement": "active",
 "conditions": {"workflow_path": {"include": [".github/workflows/quality-gate-guard.yml"], "exclude": []}},
 "rules": [{"type": "restrict_action_events", "parameters": {"allowed_events": ["pull_request_target"]}}]}
JSON
```

In the config:

- `rulerApprovers` (strict mode): GitHub logins that may approve a ruler change. Leave it empty in solo mode.
- `protectedPaths`: more files to protect. `dir/` covers a folder, a bare name matches in any folder, a path matches exactly. List the configs that loosen a metric at the source: eslint, jest/vitest coverage, checkstyle, jacoco exclusions.
- `baselineBot`: login of the App from §3. Its PR passes only if it changes nothing but `baseline.json` and the App itself made the push.

Always protected: `baseline.json`, `qualitygate.config.json`, the gate scripts, `secret-scan.mjs`, `.semgrepignore`, `osv-scanner.toml`, `.madgerc`, `.jscpd.json`, `eslint-suppressions.json`, `CODEOWNERS` and `.github/`. A config with another name must go in `protectedPaths`.

**To change the ruler in strict mode:** open the PR, have someone in `rulerApprovers` approve it, then re-run `guard`, `gate` and `code-security` (all three, even one that had passed: only then do they use the new ruler). An approval doesn't start them by itself: `pull_request_review` would run the PR's version of the workflow. The approval counts only for the latest commit; a new push needs a new one. Once approved, `gate` uses the PR's ruler.

**Monorepo:** the guard workflow reads the root config and each area's `gate` reads its own, so `rulerApprovers` and `protectedPaths` must be in all of them. `code-security` runs once, from the root, and reads `codeIgnore` from the root config. Without a root config, pass one with `--config=`.

**CODEOWNERS** adds GitHub's own review requirement on top:

```
/.github/                  @your-team
/quality-gate.mjs          @your-team
/qualitygate.config.json   @your-team
```

For strict mode only. It blocks if the branch ruleset has **Require review from Code Owners** on. Leave `baseline.json` out: with it in, every baseline PR from the App would wait for a person, and `guard` already covers that file.

An approval only proves something if the agent has no access to an approver's account.

### Known ways around the gate

| Attempt | What stops it |
|---|---|
| Lower `baseline.json`, raise `tolerances`, turn a metric off, swap the script | `--base` judges by the target branch; `guard` turns red |
| Make a report disappear | an active metric with a baseline and no value blocks |
| Silence the finding instead of fixing it | `suppressions`; for code security, comments are ignored |
| Skip the failing test | `skippedTests` |
| Delete the test | coverage, and a warning in the summary listing the deleted files |
| Edit the `gate` workflow in the PR | `guard` turns red |

**Still open:**
- In solo mode, whoever has your account can merge with `guard` red.
- The PR's code runs in the same job that measures it, so a test can write a fake report. Review test and build changes.
- A tool config left out of `protectedPaths` (an eslint rule turned off, for example) loosens its metric.
- Anyone with write access can post a check with a required name. In the ruleset, set GitHub Actions as the expected source; a workflow added by the PR can still use the same job name, and `guard` flags it.
- Adding one more rule to an existing `eslint-disable` comment doesn't raise `suppressions`.
- A weak test (no real assertion) keeps coverage up. Only `mutation` notices.
- Removing a single benchmark from the report isn't flagged, only the whole report.

---

## 3b. Pass/fail checks — e2e & regression (not ratcheted)

E2E and regression tests are **not metrics** — they're binary: the suite passes or it fails. There's no number to ratchet, and none is needed, because a failing suite already blocks the PR on its own. So they live as **separate CI jobs**, not in `baseline.json`. Add each to the branch's required status checks alongside `quality-gate`.

Why keep them out of the gate: the ratchet answers "did a metric get worse?"; a test suite answers "did behavior break?". Forcing e2e into a number (e.g. "count of passing e2e tests must not drop") is worse than a plain pass/fail — deleting a flaky test would "improve" the number while removing coverage.

```yaml
  # regression — the existing test suite; a broken behavior = a failing test
  regression:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1
      - uses: actions/setup-node@949feb2413d6458794dcd2491c4babbbce0c15c1 # v7.1.0
        with: { node-version: 22, cache: npm }
      - run: npm ci
      - run: npm test              # Node: jest/vitest.  Java: mvn -B test

  # e2e — real user flows against a running app
  e2e:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1
      - uses: actions/setup-node@949feb2413d6458794dcd2491c4babbbce0c15c1 # v7.1.0
        with: { node-version: 22, cache: npm }
      - run: npm ci
      - run: npm exec --no -- playwright install --with-deps
      - run: npm exec --no -- playwright test     # or cypress; Java: REST-assured / testcontainers
```

Visual-regression (screenshot diffing via Playwright snapshots or Percy) is the same shape — a pass/fail job, not a gate metric. Keep e2e off the fast PR path if it's slow; run it as its own required job so a red run still blocks merge.

---

## 4. Babysitting playbook

After opening the PR, drive it to green — this is the "babysitting" half. Loop until CI is green and the gate passes:

```bash
gh pr checks <pr>                         # wait for CI; see which checks fail
gh pr view <pr> --json comments,reviews   # read reviewer + gate feedback
# ... apply the fix in code, then:
git commit -am "fix: address gate/review"
# show the user the diff and ask; push only after they confirm, every round
git push
```

After fixing, resolve only the threads **opened by a bot**. A thread opened by a person is theirs to resolve: reply with what changed and leave it open. List the unresolved threads opened by bots (GraphQL — REST can't resolve threads):

```bash
gh api graphql --paginate -F owner=<owner> -F repo=<repo> -F pr=<pr> -f query='
  query($owner:String!,$repo:String!,$pr:Int!,$endCursor:String){repository(owner:$owner,name:$repo){pullRequest(number:$pr){
    reviewThreads(first:100,after:$endCursor){pageInfo{hasNextPage endCursor} nodes{id isResolved comments(first:1){nodes{author{__typename login} body}}}}}}}' \
  --jq '.data.repository.pullRequest.reviewThreads.nodes[]
    | select(.isResolved | not) | select(.comments.nodes[0].author.__typename == "Bot")
    | {id, author: .comments.nodes[0].author.login, body: .comments.nodes[0].body}'
```

Then resolve each one:

```bash
gh api graphql -f query='mutation($id:ID!){resolveReviewThread(input:{threadId:$id}){thread{isResolved}}}' -f id=<threadId>
```

**Stop rules — never break these:**
- Never change the ruler to make the gate pass: baseline, config, gate scripts, CI, lint or coverage config. Fix the code, not the bar. If the ruler is wrong, say so and let a person decide.
- Never suppress a finding, or skip or delete a test, to make a number better.
- Never push without the user's confirmation.
- Never resolve a thread opened by a person.
- Merge only if the user asked, and only with every check green, required or not. If `guard` is red, stop and hand the PR to the user: only a person merges a ruler change.
- Never force-merge, bypass required checks, or set a check's status by hand.
- If a metric genuinely must move the wrong way (rare, architectural), stop and ask the human — do not decide it yourself.
- If the fix loops without converging (~3 rounds), stop and report what's stuck.

---

## 5. Script usage

```bash
node quality-gate.mjs collect   # → metrics.json (+ .jscpd/ report)
node quality-gate.mjs check     # compare vs baseline.json → summary + exit 1 on regression
node quality-gate.mjs update    # advance baseline.json to improved values
node quality-gate.mjs check --base=origin/main   # judge by the ruler in that git ref (collect takes it too)
node quality-gate.mjs code --base=origin/main --all=all.json --new=new.json   # judge Semgrep reports (§2)
node quality-gate.mjs guard     # in a PR workflow: exit 1 on an unapproved ruler change (§3a)
node quality-gate.mjs --selftest
node quality-gate.mjs check --config=path/to/qualitygate.config.json
node quality-gate.mjs collect --preset=lite   # five fundamentals; --preset=full is the default
```

`check` writes the Markdown summary to `summaryFile` (default `quality-gate-summary.md`) — feed it to `$GITHUB_STEP_SUMMARY` or read it as the agent. It renders every active metric as a row with baseline, current, signed delta, and a status icon (❌ regressed / ✅ improved / ➖ unchanged / ⚠️ warning):

```md
## Quality Gate — ❌ 1 regression — blocking

| Metric | Baseline | Current | Δ | |
|---|---:|---:|---:|:-:|
| coverage | 7.16 | 10.42 | +3.26 | ✅ |
| duplication | 2.2 | 2.04 | -0.16 | ✅ |
| dependencies | 3 | 4 | +1 | ❌ |
| security (high) | 0 | 2 | +2 | ⚠️ |
| benchmark: parseInvoice | 1.2 ms | 1.24 ms | +3.33% | ➖ |
| benchmark: renderTable | 45 ms | 58.5 ms | +30% | ❌ |
```

Benchmark rows report a **percent** delta (absolute nanoseconds aren't readable at a glance) and mark in-band noise as ➖.

Config fields: `root` (a folder or a list of folders), `maxFileLines`, `complexityRule` (rule id in the lint report, default `complexity`), `benchmarkTolerance` (percent band, default `10`), `benchmarkHigherIsBetter` (set `true` for ops/sec), `benchmarkUnit` (display only, default `ms`), `metrics` (active list), `includeExt`, `exclude`, `duplicationFormats`, `duplicationIgnore`, `tolerances` (absolute-point band per % metric), `securityBlockLevel` (`"high"` makes high vulns block), `securityIgnore` (advisories left out until a date, §2), `codeIgnore`, `codeMinConfidence`, `codeExt` and `codeSummaryFile` (§2), `rulerApprovers`, `protectedPaths` and `baselineBot` (§3a), `reports.{coverage,lint,audit,mutation,benchmark}` (coverage/lint accept a list), `summaryFile`. `--selftest` runs inline asserts (regression blocks, ratchet advances, critical blocks / high warns) and needs no config.
