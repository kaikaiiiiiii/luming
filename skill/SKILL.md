---
name: luming
description: "Write, review, and debug Luming (.luming) page-structure files and understand their rendered structure. Also use when a page-layout or UI discussion contains Luming syntax (a fenced luming block, A / B, B [ ... ], entity style lines), even without a .luming file — the user is expressing layout intent. 中文触发：按这个布局、用 luming 表达、结构是这样、页面骨架是、页面布局；出现 Luming 语法时加载。"
---

# Luming (.luming) authoring guide

Luming is a small text DSL that describes **static page structure** — boxes, containment,
layout order, and light styling. One `.luming` file is exactly one page. This skill covers the
language itself. Concrete HTML mapping and default styles are project-document concerns
(parse-rule/style docs), not part of this skill.

There are no variables, loops, data binding, events, selectors, or runtime. If a task needs
those, express only the structure in Luming and handle behavior in the surrounding code.

## Recognizing Luming in conversation

The user and this skill share one vocabulary: when a page-layout discussion contains Luming
syntax, the user is expressing page structure, not necessarily asking for an immediate render.

Treat these as signals to consult this skill and read the content as a Luming layout:

- a fenced code block tagged `luming`, or a path ending in `.luming`;
- Luming tokens inside a UI/layout discussion: `A / B`, `A + B`, `B [ ... ]`, `Name: bg ...;`;
- phrases such as “按这个布局” “用 luming 表达” “结构是这样” “页面骨架是” together with
  such syntax.

When you detect one:

1. Read the snippet as one page: entities, containment, vertical/horizontal order, styles.
2. Treat it as structural intent. The surrounding prose may carry requirements Luming cannot
   express (sticky positioning, behavior, data, responsiveness); keep those separate and
   combine them only when implementing.
3. Match the response to the conversation: explain, discuss, or iterate at the structural
   level; produce a DOM tree or HTML only when the user asks for it, or when implementation
   is clearly the task.
4. When implementation is asked for, translate the structure using the project's existing
   conventions; if no build setup exists, expand the snippet deterministically and state
   assumptions. Do not invent entities, styles, or behavior.
5. If the snippet and the prose disagree, or the intent is ambiguous, ask one short question
   instead of guessing.

Example — the user says:

```luming
StickHeader [ SiteName + Toolbox + About + Spacer + LangSwitcher ]
```

and adds prose: “我希望这个页面顶部有一个无论如何都置顶不随页面滚动移动的顶部条”.
Interpretation: `StickHeader` is a horizontal row of five children; “always on top / does not
scroll” is a prose-level CSS/behavior requirement, not encoded in the snippet. Do not jump to
DOM conversion; discuss or implement according to the conversation.

## Cheat sheet

| Token | Meaning |
| --- | --- |
| `A / B` | vertical layout: A above B |
| `A + B` | horizontal layout: A left of B |
| `B [ A / C ]` | B contains A and C |
| `(A + B)` | grouping / layout-operand priority only; not a container, cannot be styled |
| precedence in one line | `[]` > `()` > `+` > `/` |

- Entity names: ASCII `A-Z/a-z`; Han, Hiragana and Katakana precomposed single characters;
  precomposed Hangul syllables (`U+AC00–D7A3`); `_`; `ー`. The first character cannot be an ASCII
  digit (`_` and `ー` may start a name); later characters may also use ASCII `0-9`. Names are
  case-sensitive and compared by exact code point (no Unicode normalization). Combining marks,
  Hangul jamo, other writing systems, full-width letters/digits, punctuation and emoji are not
  allowed. Examples: `Header`, `Form1`, `页头`, `ページ`, `데이터`, `ー`, `_under_score`.
  A lone `ー` is legal but poor for readable logs/diagnostics; prefer meaningful names.
- Multi-line composition is the recommended style. All lines of one file are merged before
  rendering, so later lines may reference or refine entities defined earlier:

  ```luming
  Header / Sidebar + Main / Footer
  Main [ Tabs / Content ]
  Content [ Form / Preview ]
  ```

- Inside `[]`, adjacent entities may omit `+`: `A[B C]` is `A [ B + C ]` (whitespace is
  still required). At the top level `+` is mandatory.
- Styles: `Name: <style>; <style>; ...` — `:` starts the style block; it contains one or more
  `<style>;` units and the final `;` is **mandatory**. After the last `;` comes either the end of
  the line or other entities; an entity followed by `:` opens its own style block
  (`List [A: bg red; B: bg blue;]`). A `;` inside parentheses or quotes is part of the value
  (`content "a;b"`, `url(data:image/png;base64,…)`).
  - `bg <color>` → `background-color`; `rd <n>` → `border-radius` (bare number gets `px`);
  - `tab` / `card` / `label` → preset style bundles (they expand to concrete CSS properties,
    not class names; see the project's style docs);
  - a bare number or percentage → width (`70` → `width: 70%`, `70%` → `width: 70%`);
  - any `css-property value` pair passes through, e.g. `border 1px solid #999`;
  - paired parentheses inside a value are part of the value: `bg rgba(0,0,0,.5)`,
    `width calc(100% - 20px)`, `background url(https://…)`.
- Inline style anchor binds to the occurrence it follows:
  `List [Item: bg #99f; Item Item]` gives the first Item an inline style; a separate
  `Item: bg #f99;` line sets the entity-level style for all Items, and the first Item's
  inline style wins.

## Semantics that commonly surprise

1. **Same-line parallel, cross-line override.** Different writings on one line all render
   at their written positions and never overwrite each other. A later *line* describing the
   same entity replaces its interior as a whole:

   ```luming
   A [ B ]

   A [ C ]
   ```

   The second line rewrites `A`'s interior, so `A` now contains only `C`.

2. **Same-line copies start empty.** `List [Item[Icon] Item Item]` gives the first Item an
   Icon; the two later bare Items are empty, they do not inherit the same-line interior.
   Define the interior on its own line (or earlier) and reference copies bare.

3. **One page root.** Several disjoint top-level units stack vertically into the same page,
   in document order. There is no scene-switch syntax and the output is never split into
   "scenes".

4. **Recursion is truncated, not an error.** A bare reference expands the entity's current
   interior; if that name already appears on the ancestor chain it becomes a *terminus* —
   rendered with its styles but not expanded again. Avoid cycles anyway; they are poor page
   structure.

5. **`()` only changes grouping.** It does not create a node, cannot carry styles, and may
   be dissolved by the renderer. Prefer explicit `[]` containment for real hierarchy.

6. **Style scopes.** Entity-level styles merge per property (later lines win). Inline
   occurrence styles apply to that occurrence only and beat entity-level styles.

7. **Top-level line order matters for unit selection**, but the rule is deliberately plain:
   the first line placing an unplaced entity starts a top-level unit; a later multi-entity
   line whose entities are all placed replaces the most recent unit sharing an entity.
   Avoid depending on subtle line-order effects — write one clear layout line per page:

   ```luming
   Header / Main / Footer
   Main [ Tabs / Content ]
   Content [ Form / Preview ]
   ```

   This makes Header/Main/Footer one unit; the later lines only declare interiors. Do not
   rely on `A / B` followed by `C / A`, which appends a second unit and renders A twice.

## Recommended workflow

1. Draft the structure top-down with `/` for vertical, `+` for horizontal, `[]` for real
   containment, and `()` only for layout grouping.
2. Put container interiors on their own lines; reference copies bare.
3. Add styles last, using shorthands before raw CSS.
4. Never hand-edit generated HTML — edit the `.luming` source.

## Common diagnostics and fixes

A `warning` drops the offending token and continues; an `error` skips the line and means the
output is incomplete.

| Message | Likely cause | Fix |
| --- | --- | --- |
| `Invalid character '…'` | stray symbol in the structure area | remove it; styles belong after `:` |
| `Unexpected token …` / `Expected … found EOF` | unbalanced `[]`/`()` or missing top-level `+` | balance brackets; use `+` between top-level siblings |
| `Unsupported style token: X` | unknown shorthand or malformed value | use `bg`/`rd`/preset/width number, or `css-property value` |
| `X 的内部结构被声明 N 次 …` (warning) | the same entity interior is declared multiple lines | keep one definition; later line wins |
| a `/` inside a style value | `font 12px/1.5` shorthand is not supported | avoid the `font` shorthand; write `font-size 12px; line-height 1.5;` separately (and `font-family` when needed) |
| two copies of an entity in the output | partially overlapping top-level relation lines | write the page as one clear layout line per unit |

## Minimal complete example

```luming
Header / Sidebar + Main [ Tabs / Content ] / Footer
Content [ Form / Preview ]

Main: bg #fda; 70;
Tabs: label;
Form: rd 4;
```

This renders: Header on top; Sidebar left of Main; Main contains Tabs and Content (Tabs above
Content); Content contains Form above Preview; Footer at the bottom. `Content` is defined on the
second line and used on the first — forward references are fine because parsing completes
before rendering.

## Canonical references

This skill is self-sufficient for Luming v0.1.1. In the Luming repository, the authoritative
specification is `README.zh-CN.md`; implementation-level semantics are in
`docs/parse-rule.md`, style presets in `docs/style.md`, and change history in `changes.log`.
