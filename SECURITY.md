# Security policy

## Reporting a vulnerability

Please don't describe a vulnerability in a public issue or pull request.

Use GitHub's private reporting: [Security → Report a vulnerability](https://github.com/matheuskotayko/skills/security/advisories/new).
If that page isn't available, open an issue that only asks for a private contact, without details.

Include:

- the skill or script, and the commit or tag you used;
- the steps to reproduce it, with made-up data;
- what an attacker gains.

**Never paste a real secret, token or personal data in a report**, even a private one. If you found
a leaked key, revoke it first.

This is a personal project, so there is no guaranteed response time.

## Supported versions

Fixes land on `main` only. Older tags don't get patches, so reinstall the skill to update it.

## What counts

- A script here that runs code or a command it took from the project it is reading.
- `secret-scan` printing a secret without redacting it, or reporting a clean result for something
  it didn't read.
- `quality-gate` letting a PR through by a route that isn't documented as a limit.
- Skill instructions that lead an agent to leak data, or to do something destructive without
  asking.
- A workflow recipe that gives a pull request more access than it needs.

A secret pattern that isn't detected yet, or a false positive, is a normal bug. Open an issue, with
a made-up value.

## Out of scope

- Vulnerabilities in your own project found with `self-pentest`. Report those to that project.
- Vulnerabilities in third-party tools that the scripts call, such as Semgrep or jscpd. Report
  those upstream, and tell us here if the pinned version needs to change.

Only run `self-pentest` against systems you own or have permission to test.
