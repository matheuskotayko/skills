---
name: agent-context
description: Reorganizes a repo's AI-agent documentation around one AGENTS.md per directory, with topic docs under docs/ and one copy of each project skill, and makes it actionable - numbered invariants with what guarantees them, a task-to-doc routing table and an upkeep protocol. Audits for instructions a tool never loads, broken links, docs nothing leads to and rules kept in two places. Use when a CLAUDE.md or AGENTS.md is bloated, duplicated, or drifted out of sync, when setting up agent instructions for a repo or monorepo, or when the user mentions organizing, splitting, or cleaning up AI context, CLAUDE.md, or AGENTS.md.
---

# Organize agent context

One source of truth per directory, deep detail split into docs and read on demand. The work is on
documentation: open source code only to confirm a fact a doc states.

```bash
node <skill-dir>/scripts/context-audit.mjs --root=.   # read-only, any language, needs only Node
```

It lists instruction files and docs with their size, `AGENTS.md` files hidden from Claude Code,
broken links and imports, docs nothing leads to, and lines repeated across files. It goes through
git, so it never reads `node_modules` or build output.

## Target layout

| File | Role |
|---|---|
| `AGENTS.md` (per directory) | **Canonical.** Only what applies to *every* task there: stack, structure, invariants, pointers. Aim under ~200 lines. |
| `<pkg>/docs/*.md` | One file per topic, the *why* and *how*, linked from `AGENTS.md`. |
| Project skills | One real directory per skill. Which root: [REFERENCE.md](REFERENCE.md) § Skills. |
| `CLAUDE.md`, `GEMINI.md`, `copilot-instructions.md` | **Not needed by default**, since current agents read `AGENTS.md`. Add a pointer only for an exception in [REFERENCE.md](REFERENCE.md) § Which tool reads what. |

Monorepo: a root `AGENTS.md` (overview, repo map, cross-cutting rules) plus one per package. Some
tools never load the nested one by themselves, so the root says it in words: "before touching
`api/`, read `api/AGENTS.md`".

## Workflow

1. **Audit.** Run the script. For each directory with more than one instruction file, diff them.
2. **Pick canonical.** The fuller, more current file becomes `AGENTS.md`. Bring over whatever only
   the other one says.
3. **Split by altitude.** For each section of the canonical file:
   - a rule for every task ("always / never X") **stays**;
   - narrative, lookup table, runbook, per-feature detail **moves** to `docs/<topic>.md`, leaving a
     one-line pointer;
   - history ("added in v39", "used to be…") goes **out**, git keeps it. A *why* that still drives
     decisions stays as a short **Why**.
   - Check the names a section cites (test, class, command, path) with a search for that name.
     Something you can't confirm is reported to the user, not silently kept or dropped.
4. **Shape it.** Numbered invariants with **Guaranteed by**, a **Read before…** table, a **Keeping
   context current** section, a header on each doc. Formats: [REFERENCE.md](REFERENCE.md) § Shaping the canonical file.
5. **Prune** what reads as current but isn't: [REFERENCE.md](REFERENCE.md) § Pruning.
6. **Unhide `AGENTS.md`.** Where the audit says Claude Code skips it, remove a `CLAUDE.md` that adds
   nothing, or put `@AGENTS.md` in the one that stays. `CLAUDE.local.md` hides it too, and that file
   is the user's own: propose the line, don't edit it unasked.
7. **Consolidate skills** into one real copy each.
8. **Verify.** Run the audit again: nothing hidden, broken or orphaned that you can't explain. Then
   open a new session in the agent the team uses and confirm the file loaded (Claude Code: `/context`).

## Before deleting anything

Move what is still true, search for references to the file, then **show the user the list of files
to delete, with the reason and where the content went, and wait for an OK**. Say which ones are
untracked or git-ignored: git can't bring those back.

## Don't

- Keep the same rule in two files. The audit shows repeated lines.
- Split `docs/` preemptively; only split a file already over ~200 lines.
- Add `SECURITY.md`, `CHANGELOG.md` or PR templates the project has no use for.
- Bundle a copy of a script the repo also runs inside a skill; point at the one copy.
