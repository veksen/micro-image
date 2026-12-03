# Research

A research folder records a question answered by measurement or by reading source, so the next
person can cite the answer, check it, and rerun it. ADRs in `docs/adr/` record decisions; this
directory records the evidence behind them.

Write one when the result will be cited later: by an ADR, a PR, an issue, or a code comment.
Don't write one for a PR's own before/after numbers (those go in the PR body) or for how the
benchmark tooling works (that is `BENCHMARK.md`).

## Layout

```
docs/research/
└── 2026-12-03-rust-pipeline/
    ├── README.md      # the findings, in the shape below
    ├── harness/       # scripts and configs that produced the numbers
    ├── raw/           # small raw output the README cites (text, under 1 MB in total)
    └── scratch/       # gitignored: anything large or temporary
```

- Name the folder `YYYY-MM-DD-<slug>`, dated the day the measurements were taken. A rerun on a
  later commit is a new folder that links the old one.
- Everything in the folder except `scratch/` is committed. `scratch/` is ignored by git, so a
  harness can write HARs, images, build output, and large JSON there.
- `docs/research/image-format-coverage.md` predates this layout. It stays where it is, because
  ADRs and code comments link to it.

## README shape

```markdown
# <The question, as a question>

<The answer in one to three sentences.>

**Measured on.** <Date>, commit `<sha>`, <machine: OS, CPU, cores>, <tool versions that matter:
Node, sharp, libvips, browser>.

## Results

<Tables. Every number carries its unit (ms, KB, %, ×, px).>

## Checked and not checked

<What was verified, and how. What was inferred or left unmeasured, labeled as such.>

## Reproduce

<The commands, run from the repo root, that regenerate every number above.>

## Feeds

<Issues, PRs, and ADRs that use this result.>
```

## What goes in git

| Goes in                                               | Stays out (`scratch/`)                             |
| ----------------------------------------------------- | -------------------------------------------------- |
| The README                                            | HAR files, screenshots, encoded images             |
| Harness source: scripts, configs, lockfiles           | Build output (`target/`, `dist/`, `node_modules/`) |
| Raw text output the README cites, under 1 MB in total | Multi-MB result JSON, profiles, traces             |

Large raw data is not kept. The harness and the commit SHA make it reproducible, which is the
part that lasts. If one large file is the evidence for a claim, say so in the README and attach
it to the PR that adds the folder.

Harness code under `docs/research/` is linted by oxlint and formatted by oxfmt like the rest of
the repo. It is not part of any workspace, so it is not typechecked or tested.

## Ownership

One agent or person writes one folder. Never write into a folder someone else is working in; start
your own, dated and named for your question. This also replaces shared scratch folders outside
the repo (`~/micro-image-perceptual`, `.rewrite-bench/`, `.context/`, `/mnt/project-files`):
work in your own worktree's research folder, and put temporary files in its `scratch/`.

Once merged, a folder is a snapshot of what was true on that commit. Don't edit its findings to
match later code. When a later result replaces it, add one line at the top:
`Superseded by [YYYY-MM-DD-slug](../YYYY-MM-DD-slug/).`

## From research to decision

1. Research answers the question, in its own folder.
2. If the answer forces a choice that is expensive to reverse, write an ADR that cites the
   folder. Research alone decides nothing.
3. Code comments, PRs, and issues link the ADR for the decision and the research for the
   numbers.

Research that motivates a code change lands in that PR, as its own `docs(research)` commit.
Research that stands alone gets its own PR on a `docs/<slug>` branch.
