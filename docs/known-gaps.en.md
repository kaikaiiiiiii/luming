# Known Gaps and Open Questions

[简体中文](./known-gaps.md) | [English](./known-gaps.en.md)

> This file takes over the known-gaps list from the former `ToCorrect.md` (that file was
> deleted after the 2026-12-13 technical review), and gathers the items recorded in that
> review that are not yet fixed or still need a definition from the user. Each item can be
> turned into a separate issue for tracking.

## Priority legend

- **P0**: affects correctness / security / release, or a core part of the spec is missing;
- **P1**: important but does not block a fix; needs scheduling;
- **P2**: quality or consistency improvement;
- **P3**: long-term or minor.

---

## 1. Generator (removed)

The ability to generate Vue / React / HTML component code was retired on 2026-12-13 together
with the confirmation of the v0.1 positioning: `src/generator.ts`, `tests/generator.test.js`,
`examples/generated-*`, the related types and package metadata have all been deleted, and
`--framework` was removed along with them. The generator-stage spec gaps in the former
`ToCorrect.md` (the list of tags to preserve, naming of anonymous `()`, the entry file, the
output directory structure, parent/child relative paths) no longer apply.

## 2. Boundaries of the CLI `skill` command (P1, partly decided)

- `--path` accepts absolute paths (the spec states this explicitly); since 2026-12-13 a path
  that resolves outside the project root (an absolute path or `..`) prints a warning to
  stderr, but the path is still used as given.
- `remove --all` keeps its current behavior: it deletes first-level directories of the
  project root by fixed path without checking that their contents are the bundled copy, and
  there is no `--dry-run`; a match on that fixed path is treated as an installation remnant
  and left for the user to confirm.
- `writeSkill` follows symbolic links when writing: on 2026-12-13 this was **kept as is**,
  with no extra rejection — creating a symlink inside a project and then running
  `lum skill install` is the user's own deliberate choice.

## 3. Library API (decided: CLI-only)

The project ships as a CLI tool and offers no programmatic API: `package.json` has no
`main` / `types`, the root `index.ts` / `index.d.ts` were removed, and `src/index.ts` only
aggregates modules for the CLI. The former `scenes` / `roots` dual model has been unified
into `page` + `unitLineNumbers` under "one input is one page". If a library API is wanted
later, add `exports` / `types` and document it then.

## 4. Deployment script robustness (P1, decision pending)

`scripts/deploy-gh-pages.js`:

- The "working tree is clean" check uses `git diff --quiet HEAD` and ignores untracked files:
  on 2026-12-13 this was **kept as is** — running `git add` is the committer's job, and the
  deploy only trusts committed content.
- It invoked git through `execSync` with concatenated command strings: **fixed** on
  2026-12-13 (now `execFileSync` with array arguments).
- `git worktree remove --force`: on 2026-12-13 this was **kept as is** — the temporary
  worktree is disposable by design, so no extra check of uncommitted changes is made.

## 5. The style-boundary heuristic can still swallow sibling entities (P1)

`List [Item: bg #99f Item Item]` (a missing `;`) swallows both sibling `Item`s. Since
2026-12-13 the parser emits a "style value may have swallowed a sibling entity" warning when
parsing finishes, but the root cause remains (a bare-name heuristic cannot decide
conclusively); a thorough fix needs clearer rules for where the style region ends.

## 6. Lifecycle of preview temporary files (P2)

This was changed to a private `mkdtempSync` directory written with `mode: 0o600`, and it is
**not cleaned up automatically** (preserving the "the printed path can be opened again"
semantics). If cleanup on exit is wanted, that requires accepting that the path goes stale.

## 7. Two implementations of playground and renderer (P2)

`scripts/playground-template.html` still duplicates the Fluent constants (`LEVEL_COLORS`,
`DEFAULT_STYLES`) and the render/grey-out logic; the 2026-12-13 fix corrected the bracket rules
of the style-boundary scan, but there is no single source of truth and no automated parity
test.

## 8. Consistency checks and cross-environment verification (P2)

The repository does not rely on GitHub Actions; consistency checks run locally via
`npm run verify`:

- `typecheck` + `npm test` (including the semantics matrix, and asserting that the printed
  case count equals the number of `case1` calls in the source);
- whether `playground.html` and `examples/*.preview.html` are identical when regenerated
  from the current `dist`;
- package entry shape (CLI-only: `bin.lum`, no `main`/`types`, no root `index.ts`, no
  generator leftovers);
- every `docs/*.md` has a matching `*.en.md` translation.

Node 18/20 compatibility can still only be verified by hand (`engines: >=18`; only Node 26
has been verified locally).

## 9. History and documentation cleanup (P3)

- `docs/design-notes.md` and `ChatGPT-Luming_Lang_Design_Discuss.md` were not included in this
  review round.
- After the generator was removed, `docs/design-notes.md` and the discussion document still
  keep the historical Vue/React design descriptions; these are historical records and no
  longer count as current capability.
