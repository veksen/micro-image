# micro-image

An end-to-end responsive image stack: a self-hosted image proxy, a framework-agnostic
`<Image>` component, and (planned) a build-time plugin that enriches images statically so
the component never has to discover anything at runtime.

`.claude/vision-digest.md` is injected every session, and every decision here is judged
against it. `VISION.md` carries the full architecture, non-goals, and success criteria; read it
when a change touches them.

## Stack

Node 24, npm workspaces, turbo 2. TypeScript 7 everywhere. tsdown builds the two published
packages; oxlint and oxfmt cover the whole repo as single binaries, not per-package tasks.
`apps/cache` is Fastify + sharp, `apps/docs` is Next.js 16 (pages router) on Tailwind 4, and
the React component targets React 19. Tests are vitest 4.

`CONTEXT.md` § Toolchain carries the exact pins and the breaking changes behind them.

## Done

Work is done when `/finish` passes: tests, lint, format, typecheck and build green, one
`/code-review` over the diff, and the branch rebased on `origin/main` with the checks re-run.
The suite is green on purpose — read `BUGS.md` before touching a failing test, and never
delete a ledger test to make CI pass.

Ask and wait only when a change can't be cheaply undone (a deletion, a push to `main`, a
release or anything published to npm), is a product call, or goes outside the ask. Otherwise
state the plan and proceed.

## Constraints

- **Do not run `npm run dev`.** It starts persistent watchers that never exit.
- **Default to `npm ci`.** It installs exactly what the lockfile records and never rewrites
  it. `npm install` is the deliberate tool for changing a dependency — run it on purpose,
  then commit the lockfile it produces. Never hand-edit the lockfile.
- **Never commit on `main`.** Branch first (`.claude/rules/git-workflow.md`). A PreToolUse
  hook enforces this.
- **Never revert without asking.** Prefer a forward fix. If a revert genuinely looks right,
  propose it and wait for a yes.
- **The published surface is an API.** `@micro-image/image` and `@micro-image/utils` ship to
  npm. Changing their exported names, prop shapes, `exports` map, or the URL a provider
  generates is a breaking change and needs a changeset. Adding an optional prop is not.

## Architecture invariants

Two things decay silently as the repo grows from 4 packages to ~8. Both are enforced by
judgment, not by tooling:

- **`ImageMeta` is the single source of truth.** Build-time, runtime, and no-proxy paths all
  produce the same shape. Load `.claude/skills/image-meta-contract/` before touching
  `providers/` or any future `plugin-*` package.
- **Adapters stay thin.** A framework package finds `<Image>` and rewrites it. File reading,
  sharp, caching, and LQIP live in the shared core. An adapter that grows a second job is a bug.

## Honesty

Non-negotiable, and it outranks appearing productive:

- Never claim something works without having run it. Paste the evidence.
- If a step was skipped, say which and why.
- If tests fail, report the failure with its output — do not describe it as passing.
- Asking a clarifying question beats guessing. Guessing beats nothing only when the guess is
  labeled as one.

## Agent skills

### Issue tracker

Issues live as GitHub issues on `veksen/micro-image`, via the `gh` CLI. See
`docs/agents/issue-tracker.md`.

### Triage labels

The five canonical roles, each label string equal to its name. See
`docs/agents/triage-labels.md`.

### Domain docs

Single-context: root `GLOSSARY.md` + `docs/adr/`. See `docs/agents/domain.md`.

## Reference

- `GLOSSARY.md` — domain terms, in the `domain-modeling` format
- `CONTEXT.md` — package map, conventions, toolchain pins, known bugs
- `VISION.md` — north star, architecture, non-goals, success criteria
- `BUGS.md` — the bug ledger and the `it.fails` convention that tracks it
- `docs/adr/` — architecture decisions, including eight still open
- `docs/research/` — dated findings with their harness; the evidence ADRs cite
- `.claude/rules/` — always-on: git workflow, research, mistakes
- `.claude/skills/` — on-demand: testing conventions, the `ImageMeta` contract
