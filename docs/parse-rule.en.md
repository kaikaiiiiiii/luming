# Luming parser implementation document (v0.1.1; v0.1 semantics + multilingual names and style-block revision)

[简体中文](./parse-rule.md) | [English](./parse-rule.en.md)

> This document describes the entire parse and compile pipeline of Luming according to the **current
> TypeScript implementation**, corresponding to `src/parser.ts`, `src/compile.ts`, `src/style.ts`, and
> `src/renderer.ts`. For the normative statement of the syntax see `README.zh-CN.md`; for the decision trail
> of semantic rulings see `docs/design-notes.en.md`. When changing the implementation, sync this document
> and the README first, then change the code.

## 1. Pipeline and data structures

```
.luming source
  │ parse()                              src/parser.ts
  ▼
ParsedDocument { statements, templates, templateOrder, diagnostics }
  │ compile()                            src/compile.ts
  ▼
CompileResult { mode, document, page, unitLineNumbers, diagnostics }
  │ renderPageHtml() / renderPreviewHtml()
  ▼
preview HTML (single file)
```

Core types (`src/types.ts`):

```ts
interface EntityExpr     { kind: "entity"; name: string; inlineStyles?: StylePair[] }
interface GroupExpr      { kind: "group"; direction: "row" | "column"; children: ExpressionNode[] }
interface ContainerExpr  { kind: "container"; name: string; content: ExpressionNode;
                           inlineStyles?: StylePair[] }

interface InteriorDeclaration { line: number; order: number; content: ExpressionNode }
interface TemplateDefinition {
    name: string;
    firstDefinedLine: number;
    interiorDeclarations: InteriorDeclaration[];  // every interior-structure declaration of this entity
    styles: Record<string, string>;               // entity-level styles (after the per-property merge)
}
interface StructureStatement { kind: "structure"; line: number; raw: string;
                               topLevelEntities: string[]; expression: ExpressionNode }
interface StyleStatement    { kind: "style"; line: number; raw: string;
                              entity: string; tokens: string[] }
```

Two-phase model: `parse` produces **declarations plus the merged template table**; `compile` selects the
**top-level units** and **expands** the declarations into an instance tree, synthesizing the **single page
root**. The render stage (visual or pure mode) only consumes the instance tree and never goes back to
change declarations.

The two main semantic rules (see design-notes for the decision records):

1. **Parallel within a line**: multiple interior declarations on the same line do not override each other; each binds to its written position.
2. **Cross-line override**: declarations of the same entity on different lines follow line order with the later one winning, and may override the written structure of an earlier line.

## 2. parse: line-by-line parsing (src/parser.ts)

Lines are split by `/\r?\n/` and trimmed; empty lines are skipped. Handling of each line:

### 2.1 Leading style anchor

The entity name is scanned at the start of the line (character set in §2.2); a name followed (spaces
allowed) by `:` starts the style block, scanned by `scanStyleBlock`:

* Style block grammar: `:` followed by one or more `<style>;` units; every style token ends with a
  top-level `;`, and only after the final `;` does structure begin (end of line, another entity, or a
  structure operator).
* **Paired parentheses and quotes** (`'` / `"`, backslash escapes supported) belong to the style value:
  characters such as `+ / [ ] : ;` inside them are value characters (`bg rgba(0, 0, 0, 0.5)`,
  `width calc(100% - 20px)`, `url(https://…)`, `content "a;b"`); an unpaired `)` ends the style region
  (used to close an outer `()` group, e.g. `(A: bg #fda; / B) + C`).
* The style block ends before the next `Name:` anchor (only after at least one top-level `;` has
  been read), a structure character (`+ / [ ]`), or the end of the line; its end is the last
  top-level `;` before that boundary. No top-level `;` → error "Style block must end with ';'";
  an empty style block (`A: ;`) → error.
* Multiple anchors are legal: in `List [A: bg; B: bg;]` A's style ends at the first `;` and `B:` opens
  the second style block.
* Style tokens are split on top-level `;`, resolved through `resolveStyleToken` (§5) into CSS property
  pairs, and written into `template.styles` **merged per property** (later lines override same-named
  properties); a failed parse → warning.
* If content follows the style block → the anchor entity name is **spliced back** into the structure
  expression (`A: bg #fda;/Footer` ≡ entity-level style declaration + structure `A / Footer`);
  otherwise this line is a pure style line.

### 2.2 Structure expression

`tokenizeStructure`: skip whitespace; `+ / [ ] ( )` become tokens directly; name characters follow the
rules below and are traversed by Unicode code point; a name followed (spaces allowed) by `:` →
**inline style anchor**, which likewise calls `scanStyleBlock`, and the resolved property pairs are
attached to the name token (instance-level styles, see the scope rules in §5). Any other character →
error diagnostic, and the line is abandoned.

Name character set (v0.1.1):

* First character: ASCII `A-Z/a-z`; Han / Hiragana / Katakana precomposed single code points;
  precomposed Hangul syllables `U+AC00–D7A3`; `_`; `ー`. It cannot be an ASCII digit.
* Later characters: the above plus ASCII `0-9`.
* Not allowed: combining marks (`\p{M}`), Hangul jamo/compatibility jamo, other writing systems,
  full-width letters/digits, `〆` / `・` / `ｰ` / `ﾞ` / `ﾟ`, punctuation and emoji. Names are compared by
  exact code point and are case-sensitive (no Unicode normalization); precomposed and composed forms
  (`が` vs `か`+U+3099, `가` vs `가`) are not equal.

`ExpressionParser` (recursive descent):

```
parseRoot(allowImplicitPlus = false) → parseSlash
parseSlash  → the "/" sequence of parsePlus groups, collapsed into a column group
parsePlus   → the "+" sequence of parsePostfix groups; with allowImplicitPlus, directly
              adjacent names count as "+", collapsed into a row group
parsePostfix → parsePrimary followed by "[...]" → ContainerExpr (only an entity name can be a container target)
parsePrimary → name | "(" parseSlash ")"
```

* Implicit `+` is enabled only inside `[]` (the top-level parseRoot passes false): `A [B C]` ≡ `A [B + C]`.
* `()` is only grouping: parsePrimary returns the inner expression itself; it produces no node and cannot be
  decorated with styles.
* When collapsing, adjacent groups with the same direction are merged.

After a successful parse:

1. `recordDeclarations`: **pre-order traversal** of the expression tree (a container before its content, i.e.
   reading order); each `ContainerExpr` records one `InteriorDeclaration { line, order, content }` (`order` is
   the incrementing index within the line); `entity` nodes only get ensureTemplate;
2. Every name in the tree is ensureTemplate'd and enters `templateOrder` in order of first occurrence;
3. A `StructureStatement` is produced.

### 2.3 Closing diagnostics

After all lines have been processed, every entity with `interiorDeclarations.length ≥ 2` emits one warning:
「X 的内部结构被声明 N 次（第 a、b 行），按行序后者生效；同行内的声明按书写位置各自呈现」。

## 3. compile: top-level unit selection (selectTopLevelUnits)

`structure` statements are processed in document order:

```
placed = ∅            # entity names appearing in the expression tree of any processed line
units = []
for stmt in structureStatements:
    tops = topLevelEntities(stmt.expression)     # top-level entities (a container counts by its name)
    if tops contains a name not yet placed:
        units.push(stmt)                         # new top-level unit
    else if tops.length ≥ 2:
        walk back from the most recent unit to the first unit intersecting tops, replacing that whole line
        (if there is no intersection, append as a new unit)
    else:                                        # a single entity that is already placed
        skip (recorded as a declaration only)
    placed ∪= all names in the stmt tree
```

* `unitLineNumbers` = the list of line numbers of the surviving top-level units (used by tooling for coverage
  visualization, e.g. the greying-out in the playground).
* Whole-line replacement is not a set-difference merge: entities present only in the replaced line vanish with it.
* Pure-style document (no structure lines): every entity in `templateOrder` is expanded as a root.

### 3.1 Page composition (the single page root)

**One `.luming` document is one page**: the compile output has exactly one page root. The language has no
"scene switch / end" syntax, and the output layer must not introduce scene divisions either. Rules for
composing the page root from the surviving top-level units:

1. Exactly one unit → that unit's expression tree becomes the page root directly;
2. Multiple mutually disjoint units → **arranged vertically** in document order into one column group as the
   page root (consistent with the natural top-down flow of an HTML document).

Example: with the three lines `header / main [up + down] / footer`, `main[good bad]`, and
`header / main [left + right] / footer` → the page root is the last layout line (it replaces the first line),
the interior of main takes the last declaration `left + right`, and the middle line is entirely dropped.

Example: `Page [ Content ]` + `Main [ Content ]` + `Content [ Icon ]` → the page root arranges the two units
Page and Main vertically, and each expands into a complete copy (presented one after the other on the same page).

Example: the two lines `Row [ Col[Titles] + Col[Body] ]` and `List [Item Item Item]` → on the same page Row is
followed by List arranged vertically; the output is not split into multiple outputs.

## 4. compile: expansion and recursive truncation (expandExpr)

For each top-level unit, `expandExpr(expression, unitLine, document, diagnostics, path, budget)` runs top-down from its `expression`,
where `path` is the ancestor chain (a stack of template names):

* **group** → `RuntimeLayoutGroup`, with children recursed.
* **container X** (this position has a written interior C):
  1. `makeNode`: instance styles = entity-level styles (merged) + this position's inlineStyles (instance-level override);
  2. content resolution: if `X` has declarations whose line number is **> unitLine** → take the content of the
     **last** of them (cross-line override intruding into a line); otherwise use the written C (parallel within a line, rendered as written);
  3. `path.push(X)` → recurse into the content → `path.pop()`.
* **bare reference X** (this position has no written interior):
  1. **Path check**: X is already in `path` → return a **terminus** (Terminus: rendered normally, entity-level
     styles applied, no further expansion, `terminated: true`);
  2. content lookup: the last declaration with line number > unitLine → otherwise the last declaration with
     line number **< unitLine** (**same-line declarations are not in the pool**, e.g. the last two bare `Item`s
     of `List [Item[Icon] Item Item]` are empty) → otherwise empty; when one line contains several `X[...]`
     declarations, take the last of them in written order on that line (the innermost / latest);
  3. `path.push(X)` → recurse → `path.pop()`.

**Termination**: definition lookup and expansion happen only for a bare reference whose X is not in path, and
each definition fetch makes that branch's path strictly longer; written nesting is finite text. Expansion
therefore necessarily terminates. The implementation additionally enforces a `path` depth limit of 1000 and
an expansion node budget of 200000 (`ExpandBudget`): exceeding either emits one `error` diagnostic and
truncates expansion (`minimalLayoutNode`), so extreme input neither overflows the stack nor exhausts memory.

## 5. Styles (src/style.ts)

| token | Resolution |
| --- | --- |
| `bg <color>` | `background-color: <color>` |
| `rd <n>` | `border-radius: <n>` (a bare number automatically gets px) |
| `tab` / `card` / `label` | preset style classes, expanded into concrete CSS property groups (see docs/style.en.md) |
| bare number `70` | `width: 70%` |
| bare percentage `70%` | `width: 70%` |
| `css property value` | the property pair is stored verbatim (e.g. `border 1px solid red`); it is escaped as HTML entities when emitting HTML (see §6) |

An unresolvable token → warning, and the token is dropped.

When a style value contains HTML special characters (`"` `<` `>` `&`), an extra warning is emitted (an
output-layer escaping notice; it does not affect the artifacts, and the CSS semantics are unchanged).

**Paired parentheses** in a style value belong to the value as a whole (they are not split by structure
characters inside the parentheses), so `bg rgba(0, 0, 0, 0.5)`, `width calc(100% - 20px)`, and
`background url(https://…)` can all be written directly; a `/` outside parentheses is still a structure
operator (values such as `font 12px/1.5` cannot be written directly yet, see §8).

Scope and priority:

1. **Entity-level**: leading anchors / pure style lines. Merged per property, with later lines overriding earlier
   ones. Applies to all instances.
2. **Instance-level**: the `name:` anchors inside structure expressions. Applies only to the one instance at the
   anchored position and **overrides entity-level**. Instance-level styles never override each other and are
   never overridden by later lines.
3. A terminus carries only entity-level styles.

## 6. Output layer

* **renderer.ts**: the page root renders as one nested flex tree, with two modes.
  * **Visual mode (default)**: uses the **Microsoft Fluent 2** design language — entities carry depth-colored
    borders (the Fluent 2 shared palette: brand blue `#0F6CBD`, purple, green, orange, red, teal, rotating level
    by level), 8px medium corner radius, layered shadows (elevation 4), the Segoe UI font, and labels in the
    secondary text color (with an appended `Terminus` marker); children of a `+` horizontal group default to
    `flex: 1 1 0` **sharing the width equally** (children with an explicit `width` / `flex` keep their own
    setting); explicit styles override all defaults.
  * **Pure mode (`--pure`)**: emits only the styles the author explicitly declared; adds no borders, colors,
    shadows, padding, or labels, supplying only the layout-essential `display: flex` / `flex-direction`.
  * **Output form**: a `<div class="luming-page">` fragment by default; `--html` wraps it into a complete
    single-file document.
  * **HTML escaping**: before style values are written into `style="..."`, `"` `<` `>` `&` are uniformly escaped
    (after HTML entity decoding the CSS semantics are unchanged; this is always on, with no way to turn it off).
    A complete document in pure mode does not emit an empty `<style>` block; the page is still wrapped by
    `luming-page`, and the column group carrying multiple top-level units keeps its layout-essential flex.
* **CLI (cli.ts)**: `lum g` / `lum preview` print diagnostics one by one to **stderr** (the preview HTML still
  embeds the diagnostic list); warnings only → exit code `0`; any error → the artifacts are still written but
  the exit code is `1`; argument/IO errors → `1`. `lum g` defaults to stdin→stdout; `-i`/`-o` switch to files.

## 7. Verification case matrix

The following cases are verified automatically by `tests/semantics-matrix.js` (part of `npm test`; all 19
currently pass; the case count is printed dynamically by the script from the number actually executed):

| Case | Result |
| --- | --- |
| `A[A]` | `A └ A(Terminus)` in two levels |
| `A[A[A]]` | `A └ A └ A(Terminus)` in three levels (parallel within a line) |
| `A[B]` + `B[A]` | `A └ B └ A(Terminus)` |
| `B[C]` + `C[B]` | `B └ C └ B(Terminus)` |
| `list[item item item]` + `item[list]` | `list[item[list(Terminus)]×3]` |
| `Page[Content]` + `Main[Content]` + `Content[Icon]` | two complete copies |
| `A / B` + `A + B` | page root is `A + B` (whole-line replacement) |
| 3-line revision `header / main [up + down] / footer` | the later line `main[good bad]` takes effect |
| quickstart single line | the single line is equivalent to the three lines |
| quickstart three lines | the page root matches the single-line form |
| `Row [Col[Titles] + Col[Body]]` | two distinct columns (parallel within a line) |
| `List [Item[Icon] Item Item]` | only the first item contains Icon (same-line declarations are not in the pool) |
| `List [Item: bg #99f; Item Item]` + `Item: bg #f99;` | first item #99f, the rest #f99 |
| `A: bg #fda;/Footer` | entity-level styles + structure `A / Footer` |
| `页头 / 主区 [ 标签 / 内容 ]` | CJK names parsed by code point |
| `List [A: bg red; B: bg blue;]` | multiple style anchors on one line |
| quickstart + `Main [Good Bad]` | Good Bad wins (cross-line override intrudes into a line) |
| `Row[...]` + `Col [Common]` | the later line's independent declaration wins |
| `A [ X ]` + `A [ Y ]` | re-declaration warning, `A[Y]` takes effect |

## 8. Known edges

* **Partially overlapping relation lines**: `A / B` followed by `C / A` (entity sets that intersect but are not
  equal) — currently handled as a new top-level unit (C/A is appended as a new unit), so A is rendered twice.
  To be decided in a later version (whole-line replacement or coexistence).
* **A `/` outside parentheses is still a structure operator**: CSS shorthands such as `font 12px/1.5 Arial`
  cannot be written directly; do not wrap them in parentheses — `font (12px/1.5)` just produces the invalid
  CSS value `(12px/1.5)`. Split it into `font-size 12px; line-height 1.5;` (plus `font-family` when needed).
  A `/` inside parentheses is unaffected; when a style value contains unpaired parentheses the boundary
  cannot be inferred, so a warning is reported for a meaningless token (or a structure-line error is triggered).
* **The boundary between inline styles and sibling entities** is terminated by `;`: a style block is
  `:` followed by one or more `<style>;`, and content after `;` is structure; structure must not end
  with `;` (otherwise it becomes a style token).
* **Quotes**: `;` / `:` / operators inside `'` / `"` are value characters; an unclosed quote is an error.
* **`Name:` inside a style value**: outside quotes/parentheses, and after at least one `;`, a `Name:`
  is treated as a new anchor; quote such values if they are meant literally.
