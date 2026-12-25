# Organize agent context — reference

## Claude Code loading mechanics

Confirmed against the Claude Code memory docs. These drive the layout.

- Claude Code loads `CLAUDE.md` and `CLAUDE.local.md` from the working directory and **every
  directory above it**, concatenated root-first.
- It reads `AGENTS.md` directly (v2.1.277+) **only when none of `CLAUDE.md`, `.claude/CLAUDE.md`,
  `CLAUDE.local.md` exists** in the cwd or above (`~/.claude/CLAUDE.md` and managed ones don't count).
  With any of those present and no import, `AGENTS.md` is **not loaded**, and nothing says so. A
  git-ignored `CLAUDE.local.md` does this on one machine only, so the rest of the team never sees
  it. A `CLAUDE.md` that imports it loads it once. Before v2.1.281 some sessions (Bedrock,
  telemetry off) read `CLAUDE.md` only. The `Project instructions` setting (`/config`) can force `claude-md-and-agents-md`
  (deduped) or `claude-md`. Source: the Claude Code memory docs, "AGENTS.md" section; versions
  come from that page, re-check them.
- An `AGENTS.md` or `CLAUDE.md` in a **subdirectory** loads *on demand* — when the agent reads a
  file in that subtree, not at launch. So a monorepo's `packages/api/AGENTS.md` only costs context
  while working in `packages/api/`. The nested `AGENTS.md` loads only if that directory has
  none of the three `CLAUDE` files of its own.
- `@path/to/file` **imports**: expanded into context at launch alongside the file that references
  them. Relative paths resolve against the *importing* file, not the cwd. Parsing skips Markdown
  code spans and fenced blocks — so `` `@Valid` `` in backticks is safe, a bare `@Valid` is not
  (it tries to import `./Valid`). Max import depth 4.
- Block-level HTML comments (`<!-- ... -->`) are **stripped before** the content enters context.
  Use them for maintainer notes that shouldn't cost tokens. (They stay visible when a human opens
  the file, or when the agent Reads it directly.)
- Target **under ~200 lines** per `CLAUDE.md`; a file over 4 MiB is skipped entirely. Shorter =
  better adherence.
- `.claude/rules/*.md` with `paths:` frontmatter — instructions scoped to a glob, loaded only
  when the agent opens a matching file. A Claude-only alternative to a `docs/` split for
  "only matters when touching X" guidance. Rules **without** `paths:` load every session like
  `.claude/CLAUDE.md`.
- Survives `/compact`: the root `CLAUDE.md` is re-read from disk; nested `CLAUDE.md` and
  path-scoped rules reload when the agent next touches a matching file.

## Which tool reads what

`AGENTS.md` alone is the default. From each tool's docs, checked in Dec 2026; these move, so
re-check the row you depend on:

| Tool | `AGENTS.md` | Nested `AGENTS.md` | Project skills |
|---|---|---|---|
| Claude Code (2.1.277+) | yes, unless a `CLAUDE.md` or `CLAUDE.local.md` hides it | on demand | `.claude/skills/` |
| Codex | yes | from the root down to the working directory | `.agents/skills/` |
| Antigravity | yes, with `GEMINI.md` | no: only the open folder and its parents | `.agents/skills/` |
| Copilot: VS Code, cloud agent, CLI, code review on github.com | yes | VS Code: experimental for local agents, off by default | VS Code: `.github/skills/`, and the Claude and Codex folders for those agents |
| Grok Build | yes | yes | `.agents/skills/`, `.cursor/skills/`, `.claude/skills/` |
| Gemini CLI (replaced by Antigravity CLI in June 2026) | only if listed in `context.fileName` | on demand, same condition | `.agents/skills/`, `.gemini/skills/` |
| Copilot in JetBrains, Visual Studio, Xcode | not listed in the docs | not listed | not stated |

A tool missing here: check its docs, or ask it in a new session to name the instruction files it loaded.

Limits: Antigravity reads up to 24,000 bytes per file. Codex stops adding files at 32 KiB for the
whole chain from the root down (`project_doc_max_bytes`), so in a monorepo the package's own rules
are the ones cut. The audit reports both. Codex also reads `AGENTS.override.md` *instead of* the
`AGENTS.md` beside it, so a forgotten one hides the real rules.

### When a pointer is worth it

- A `CLAUDE.md` has to stay (Claude-only lines), or a `CLAUDE.local.md` exists: put `@AGENTS.md` in it.
- Someone runs a Claude Code that can't read `AGENTS.md` directly (see § Claude Code loading mechanics).
- The team uses a tool from the last two rows: `GEMINI.md` with `@AGENTS.md`, or a one-paragraph
  `.github/copilot-instructions.md`.

```markdown
@AGENTS.md

Don't add rules here; edit `AGENTS.md` or the matching `docs/*.md`.
```

A pointer never carries rules of its own, or it becomes a second source that drifts. Prefer the
import to a symlink (`ln -s AGENTS.md CLAUDE.md`), which breaks on native Windows checkouts. The
import never double-loads. If a `SessionStart` hook prints `AGENTS.md`, remove the hook.

## Splitting by altitude

The test for every section of a bloated canonical file: **would the agent need this on every
task in this directory?**

| Stays in `AGENTS.md` | Moves to `docs/<topic>.md` |
|---|---|
| "`core` module is framework-free" | *why* that boundary exists, the bug that motivated it |
| "every list endpoint is paginated, never returns a bare array" | the full pagination implementation walk |
| exception → HTTP status table (short, load-bearing every handler change) | the auth method table, per-role capability matrix |
| build / test commands | build troubleshooting, "the migration failed in prod" runbook |
| "codes are generated server-side, stored without separators" | the per-entity code format table |
| pointers to the `docs/` files | per-feature deep-dives (file upload, audit log, status flow) |

Leave a one-line pointer where content moved: `` Auth: `AuthService` centralizes checks — table in [docs/authz.md](docs/authz.md). ``

## Shaping the canonical file

Moving text to the right file is half the job. The other half is making the canonical file
something the agent can act on.

### Invariants with "Guaranteed by"

Number the rules that must never break, so a review can cite them ("invariant 3"), and say what
keeps each one true:

```markdown
3. **Every list endpoint is paginated** — never returns a bare array.
   *Guaranteed by:* `PaginationContractTest` (scans every controller).
4. **HTTP calls only live in `data/<domain>`**, never in a screen component.
   *Guaranteed by:* review (no lint rule).
```

The *Guaranteed by* line is the point: writing it shows how many rules rest on review alone —
the fragile ones. Before writing a test or class name there, confirm it exists (`grep`/`find`).
A rule that keeps breaking earns a guard (a test, a lint rule, a CI script), and the line is
updated in the same PR.

### "Read before…" table

Route by task, not by topic. The agent knows what it is about to do, not which doc covers it:

| Before you… | Read |
|---|---|
| add or change an endpoint | `docs/authz.md` (roles), `docs/architecture.md` (pagination) |
| touch the order status flow | `docs/status-flow.md` |
| change a screen | `DESIGN.md` |

This replaces a flat "where to find more" list.

### "Keeping context current" section

A short protocol in the root `AGENTS.md` (packages link to it, they don't repeat it):

- a doc changes in the **same PR** as the code it describes;
- the text holds the **current state**; history is git's job;
- open items go in a **Pending** list at the end of the doc, not mixed into the rules;
- cite an issue/commit/PR only where a line exists *because of* a bug or an outside constraint.

### Standard header on every `docs/*.md`

```markdown
# Status flow

> **Read before:** changing a status, a transition, or who can move an order.
> **Invariants it details:** 5, 7 (see AGENTS.md).
```

The header tells the agent within two lines whether this file is the one it needs.

## Pruning

An agent can't tell a stale file from a current one; it reads both as the truth. Move anything still
true into its canonical place, check nothing else links to it (`git grep -n <file-name>`), and get
the user's OK on the list before deleting. A doc the audit calls orphaned is a question, not a
verdict: it may only need a link.

| Usually stale | What to do |
|---|---|
| A generated doc site (Docusaurus, MkDocs…) repeating `docs/`, with no deploy | Move the unique bits, delete the site |
| Specs/plans of features already shipped | Delete; keep the spec tooling for new work. A code comment citing one points at the PR instead |
| Loose review files (design review, audit) whose findings were applied | Delete; `.gitignore` the folder the tool writes them to |
| Code comments that say "see CLAUDE.md" when `CLAUDE.md` is now a pointer | Point at the real doc |
| Empty or orphan files (a lockfile with no manifest) | Delete |

**Blocks other tools inject** (memory/routing snippets kept between HTML-comment markers) count
against the ~200-line budget. If only one tool needs it, keep it inside an HTML comment or in that
tool's own file; don't let it crowd out the repo's rules.

## Skills

**Project skill vs personal skill.**
- *Project skill* — genuinely part of this repo's machinery (a quality gate the CI runs, a
  repo-specific review checklist). Versioned in the repo.
- *Personal skill* — reusable across projects, a style or workflow preference (caveman, ponytail,
  a house design skill). Stays **out** of the repo: a Claude Code plugin, `~/.claude/skills/`, or
  a personal skills repo installed per machine. Its *output* that matters to the project (a
  `DESIGN.md` it generated) is committed as plain markdown; the generator is not.

**One real copy of each skill**, `<root>/<name>/` with `SKILL.md` (+ `REFERENCE.md`, `scripts/` as
needed). The root depends on the tools the team runs (table in § Which tool reads what):

- **Only tools that read `.claude/skills/`** (Claude Code): keep the skills there. Remove an
  `.agents/skills/` left over with no reader, after confirming nobody on the team uses one.
- **Only tools that read `.agents/skills/`** (Codex, Antigravity): keep them there.
- **Both:** real directories in `.agents/skills/`, and one symlink per skill for Claude Code, which
  follows them: `ln -s ../../.agents/skills/<name> .claude/skills/<name>`. Link each skill, since
  the docs only cover links at that level. On native Windows a checkout turns symlinks into text
  files unless `core.symlinks` and Developer Mode are on; there, keep `.claude/skills/` real and
  tell the other tool to read it from `AGENTS.md`.

Two real copies are the thing to remove. If they differ, diff them and merge before deleting one.

**Never bundle a script copy.** If a skill runs a script that the repo also runs (CI, a hook),
the script lives once in `scripts/` and the `SKILL.md` points at it (`../../../scripts/x.mjs`).
Two copies drift — the "which one wins" rule is the smell that proves it already happened. If the
skill is a local fork of an upstream skill's script, say so in the script header and note the
patch to re-apply on sync.

**`.gitignore`.** Version the skill root. Ignore only the local noise: `.claude/worktrees`,
`.claude/settings.local.json`.

## Worked before / after (monorepo, team on Claude Code and Codex)

```
BEFORE                                   AFTER
CLAUDE.md            (823 lines, real)    (deleted, content moved)
AGENTS.md            (123, stale, drift)  AGENTS.md            canonical, ~90 lines
                                          docs/
                                            architecture.md   modules, persistence, pagination, CORS
                                            authz.md          role table, 401 vs 403, test layers
                                            domain.md         entity table, business codes
                                            <feature>.md      one per deep feature
                                            build-troubleshoot.md  traps + prod runbooks
frontend/AGENTS.md   (fine, 110)          frontend/AGENTS.md   unchanged, named in the root file
CLAUDE.local.md      (personal, ignored)  CLAUDE.local.md      + @AGENTS.md, added by its owner
.agents/skills/qg/   real                 .agents/skills/qg/   SKILL.md + REFERENCE.md
.claude/skills/qg/   forked copy          .claude/skills/qg    symlink to it
scripts/qg.mjs         + script copy      scripts/qg.mjs       one copy, provenance header
```

Net: the same knowledge, redistributed by altitude; one copy of each skill and script; every tool
on the team loads the same rules.

## Templates (optional)

A `.github/pull_request_template.md` is worth adding if the team wants consistent PR descriptions.
Adapt, don't copy: swap the verification commands for the repo's real ones, and drop sections that
don't apply (semver "release impact", "CHANGELOG merge gate") unless the project actually versions
releases. Same for `ISSUE_TEMPLATE/` — match the project's domain (environments, user roles).
