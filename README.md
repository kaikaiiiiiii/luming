# **Luming** (路明)

[简体中文](./README.zh-CN.md) | [English](./README.md)

<span style='color: #ffb464; font-weight: bold;'>**Luming**</span> is a textual language and accompanying implementation tool used to describe static page structures. Its core goal is **to provide a simplified, readable textual expression for webpage interface structures.**

## Why Luming?

In front-end development, developers often need to translate abstract page ideas, layout sketches, or interaction concepts into visual results. Traditional design tools or vector graphic formats can be cumbersome to use, or the results they generate are difficult to map directly into reusable code components.

**Luming**'s design philosophy addresses this gap: **Allowing page structure, layout relationships, and visual hierarchy to be expressed through clear, concise text, while retaining the ability to generate previews.**

Goals:

- Express page structure hierarchy using concise text

- Enable version control (diff-friendly)

- Quickly generate structural previews

- Assist Vibe Coding and structural communication

Features:

- Text-based DSL for describing interface structures

- Supports features like **composition**, **layout**, and **declarative overrides**

- Separates structure from style modifications, maintaining clear page hierarchy

- Can be combined with AI or automation tools to help produce page-structure references

Constraints:

- Not a replacement for visual design tools

- Not a CSS substitute

- Not a front-end framework

- Not a dynamic templating language

## Quick Start

```text
Header / Sidebar + Main [ Tabs / Content ] / Footer
Content [Form / Preview]

Main: bg #fda; 70;
Tabs: label;
Form: rd 4;
```

The above text can be parsed by **Luming** into a visual interface preview:

![Quick start preview](img/quickstart.svg)

Luming itself compiles documents to HTML only; it does not emit Vue / React component code.
If you need the same structure inside a framework project, use the compiled HTML as a
reference and implement the components in that project.

Or let your AI editor (agent) understand **Luming** directly: this project maintains
a **luming skill** (a domain-knowledge file written for AI coding agents) and ships a
CLI command `lum skill install` to install it into a project, so agents can correctly
write, edit, and debug `.luming` files — see [Integration Roadmap](#integration-roadmap) below.

In the quick example, we defined a page structure containing Header, Sidebar, Main, and Footer. Inside Main, there are Tabs and Content, and Content further contains Form and Preview. With concise syntax, we can clearly express the page's hierarchical relationships and layout.

Beyond the structure, we can also add style modifiers for each entity, such as Main's background color, Tabs' label style, Sidebar's width, and Form's border radius. These styles are defined separately from the structure, keeping the page hierarchy clear while providing enough flexibility to adjust the visual effect. Visual mode automatically adds some CSS to make the result easier to see; pure mode (`--pure`) emits only the styles you explicitly specified plus the properties layout requires, and inherits no default appearance.

Although **Luming** cannot directly generate complete design drafts or high-fidelity prototypes, or produce fully functional front-end code, its goal is to provide **a tool for quickly expressing and iterating on web interface structures**, helping developers rapidly prototype and build usable page-structure references, which is particularly useful in Vibe Coding.

# Syntax v0.1.1

> **v0.1 semantics are finalized; the current syntax version is v0.1.1** (multilingual Unicode names +
> style-block `;` revision). This chapter is the normative syntax description. The
> implementation-level documentation of parsing, merging, and expansion semantics
> is in [docs/parse-rule.en.md](docs/parse-rule.en.md) (described after the actual
> interpreter); the design-decision trail is in [docs/design-notes.en.md](docs/design-notes.en.md).

<span style='color: #ffb464; font-weight: bold;'>**Luming**</span>'s syntax is designed to be concise and intuitive, allowing for the quick expression of interface structures and layout relationships. Here are the basic syntax rules for version v0.1:

## Entity Names

- Entities are defined by names. Allowed characters: ASCII Latin letters; Han, Hiragana, Katakana (precomposed single code points); precomposed Hangul syllables; `_`; `ー`. The first character cannot be an ASCII digit (`_` and `ー` may start a name); later characters may also include ASCII digits. Names are compared by exact code point and are case-sensitive (no Unicode normalization). Combining marks (e.g. `か` + a voicing mark), other writing systems, full-width letters/digits, punctuation and emoji are not allowed. Multiple entities are separated by newlines or relationship operators (`/`, `+`, `[]`); spaces only separate sibling entities inside `[]` (where `+` may be omitted), so separating top-level entities with spaces is a syntax error. For example:

  ```
  Part1
  页头
  ページ
  데이터
  ー
  _under_score
  ```

- Within the same document, the same entity name can appear on multiple lines, and they will be treated as the same entity. Users do not need to write overly long single lines to express complex hierarchies. For example:

  ```
  Header / Sidebar + Main [ Tabs / Content [Form / Preview]] / Footer
  ```

  is equivalent to:

  ```
  Header / Sidebar + Main  / Footer
  Main [ Tabs / Content ]
  Content [Form / Preview]
  ```

  is equivalent to:

  ```
  Header / Sidebar + Main / Footer
                     Main [ Tabs / Content ]
                                   Content [ Form / Preview]
  ```

  This equivalence holds strictly only when no entity's interior is declared more
  than once in the document; when an entity's interior is declared multiple times,
  the single-line form (parallel within a line) and the split form (cross-line
  override) can differ. See the [extended explanation](docs/rule-explains.en.md).

- When multiple same name entities appear on the same line, they are treated as multiple distinct copies of that entity. For example:

  ```
  List [Item Item Item]
  Item [ Icon Text ]
  ```

  is equivalent to:

  ```
  List [Item[ Icon Text ] Item[ Icon Text ] Item[ Icon Text ]]
  ```

> To clarify again, **Luming**'s goal is not to directly generate production-ready engineering code, and it does not include features like component instantiation, lifecycle methods, or mixins. Allowing multiple entities with the same name on one line is because this is a very common and typical scenario in prototyping interfaces. However, in actual engineering, the cyclic reuse of components is often related to iterating over real business data, which is handled by engineering code generation. **Luming** does not help you generate loop code; it only helps you quickly express this structural relationship during the prototyping phase for iteration and preview.

## Layout Relationship Expressions

<table>
<tr>
<td valign="middle"><img src="img/layout-vertical.svg" alt="A above B" width="82" height="80"></td>
<td valign="middle"><code>A / B</code> means A is above B at the same hierarchical level. This is the most common arrangement in a plain HTML document.</td>
</tr>
</table>

<table>
<tr>
<td valign="middle"><img src="img/layout-horizontal.svg" alt="A left of B" width="80" height="82"></td>
<td valign="middle"><code>A + B</code> means A and B are on the same level, with A to the left and B to the right.</td>
</tr>
</table>

<table>
<tr>
<td valign="middle"><img src="img/layout-contain.svg" alt="B contains A and C" width="82" height="82"></td>
<td valign="middle"><code>B [ A / C ]</code> means B is the container for A and C. <code>[]</code> indicates a containment relationship.</td>
</tr>
</table>

<table>
<tr>
<td valign="middle"><img src="img/layout-horizontal-vertical.svg" alt="A and B above C" width="82" height="80"></td>
<td valign="middle"><code>A + B / C</code> means A is at the top-left, B at the top-right, and C is below A and B, all on the same hierarchical level.</td>
</tr>
</table>

<table>
<tr>
<td valign="middle"><img src="img/layout-group.svg" alt="A left of B above C" width="80" height="82"></td>
<td valign="middle"><code>A + (B / C)</code> means A is on the left, B is at the top, and C is at the bottom-right, all on the same level. <code>()</code> indicates forcing priority within the same level. That is, B and C are grouped together first, then this group is arranged horizontally with A.</td>
</tr>
</table>

Note: The `()` grouping symbol is a special one, implemented differently in various layout schemes. In flexbox layouts, or older in float layouts, an extra container element is needed to achieve the corresponding effect. In such cases, `()` is equivalent to an anonymous `[]`. For Grid layout, no extra container element is required; elements are arranged directly within the same level. According to **Luming**'s design philosophy, `()` is semantically defined as '**layout operation priority**' rather than directly mapping to an anonymous container or hierarchical relationship.

## Operator Precedence

Within the same line, the precedence of operators is: `[]` > `()` > `+` > `/`.

- For example, for `A + B / (C / D [ E + F ])`, first `[]` is processed, grouping E and F horizontally as a whole, making it the content of D.

- Then, within `A + B / (C / D)`, `()` is processed, grouping C and D vertically as a whole.

- Third, `+` is processed, grouping A and B horizontally as a whole.

- Finally, `/` is processed, grouping A+B and C/D vertically as a whole.

Alternatively, think of it this way:

- First, extract the contents within `[]` and `()`.

- Then, use `/` to split the entities and parenthesized groups, arranging them vertically.

- Finally, check within each group for `+`, and arrange horizontally if present.

- For example, `A / B + C + D / E` is equivalent to `A / (B + C + D ) / E`

Unlike arithmetic operators, there is no inherent rule in page layout that division is tighter than addition. Considering that page layout naturally flows from top to bottom, **Luming** chose a precedence rule that processes vertical relationships first, then horizontal relationships within the same level, aligning better with the natural hierarchy of page structures.

## Styles

`: ;`: Content between `:` and `;` represents style modifications. For example: `A: bg #fda; 70;` means entity A has a background color of #fda and a width of 70%. A style block starts with `:` and contains one or more `<style>;` units; the final `;` cannot be omitted, and the entity before `:` owns the block. Style properties can be complete CSS styles, or abbreviations or style classes provided by **Luming**'s presets.

Paired parentheses and quotes inside a style value are part of the value, e.g. `bg rgba(0, 0, 0, 0.5)`, `width calc(100% - 20px)`, `background url(https://example.com/a.png)`, or `content "a;b"`: characters such as `/`, `;`, and `+` inside the parentheses or quotes are never interpreted as structure operators. Outside them, `+` `/` `[` `]` still end the style area (so `A: bg #fda;/Footer` means "style of A + structure A / Footer"), and an unmatched `)` also ends it (for groupings such as `(A: bg #fda; / B) + C`).

**HTML escaping at the output layer**: before a style value is written into `style="..."`, `lum` converts `"` `<` `>` `&` into HTML entities (`&quot;` `&lt;` `&gt;` `&amp;`). Browsers decode these entities before CSS parsing, so the rendered result and CSS semantics are unchanged. Escaping is always on and has no off switch — `.luming` provides no way to embed raw HTML inside a style value. Style values containing these characters produce a `warning`; the output is still complete.

**Luming**'s design goal is to quickly express and iterate on interface structures, not to replace professional design tools or generate high-fidelity design drafts. It primarily focuses on layout and hierarchical relationships, rather than detailed visual design. Nevertheless, **Luming** supports direct use of CSS styles and also offers some common CSS shorthand abbreviations and even several predefined CSS classes to save time. For a specific list, please refer to [the documentation](./docs/style.en.md).

## Compositional Syntax

Users can use multiple lines to express the hierarchical relationships and style modifications of the same entity for better readability. Multiple lines are the recommended form. Single-line abbreviation is achieved through **inline style anchors** — styles written directly at an entity's occurrence:

```
List [Item: bg #99f; Item Item]
```

An entity's own entity-level style (e.g. `R: bg #fda; 70;`) should be written on its own line; style suffixes written after a container's brackets (e.g. `R [ T / V ]: bg #fda;`) are **not supported**.

## Advanced Usage

**Luming** allows users to define styles or properties for the same entity multiple times within the same document, and also permits the use of compositional syntax for more flexible expression. These mechanisms are initially intended to enhance the readability of **Luming** documents, but this flexibility also brings additional features to **Luming**:

- Inline Repetition: When multiple entities with the same name appear on the same line, they are treated as multiple distinct copies of that entity. For example:

  ```
  List [Item Item Item]
  ```

- Entity Style vs. Individual Copy Style:

  ```
  List [Item: bg #99f; Item Item]
  Item: bg #f99;
  ```

  The final effect is that the first Item inside List has a background color of <span style="background-color: #99f;">#99f</span>, while the second and third Items have a background color of <span style="background-color: #f99;">#f99</span>.

- Subsequent Definitions Override Previous Definitions:

  When the same entity is defined multiple times in a document, later defined properties override earlier ones. For example:

  ```
  A: bg #fda; 70;
  A: bg #99f;
  ```

  The final effect is that A's background color is <span style="background-color: #99f;">#99f</span>, and its width remains 70%.

  The same rule applies to hierarchical relationships and containment — note that
  overrides happen **across lines**: multiple writings within one line do not
  override each other and render at their written positions (see the
  [extended explanation](docs/rule-explains.en.md)). For example:

  ```
  A / B
  A + B
  ```

  The final effect is that A and B are on the same level, with A on the left and B on the right.

  ```
  A [ B C ]
  A [ D E ]
  ```

  The final effect is that A contains D and E, while B and C are no longer content of A.

  When the same entity's interior `X[...]` is written more than once on one line,
  the declarations are recorded in writing order; a **bare reference** that falls
  back to that line's definition uses the **last** declaration (the innermost one
  in writing order).

- Reusing Copies

  There are two ways to reuse copies of the same entity:

  ```
  List [Item Item Item]
  ```

  and

  ```
  Page [ Content ]
  Main [ Content ]
  ```

  Note that this is not a case of a subsequent definition overriding a previous one. The definition of Main does not override the definition of Page, and vice versa. They simply share a Content entity. During the rendering phase, two copies of Content will be generated, one placed inside Page and one inside Main.

- Finite Expansion

  ```
  A [A]

  B [C]
  C [B]
  ```

  In **Luming**'s design, circular inclusion is allowed but is explicitly defined as finite expansion. When rendering, every **bare reference** (an occurrence without a written interior) checks the current ancestor chain before fetching its entity's definition: if the entity is already on the chain, that reference itself renders as a **terminus** — rendered normally with its styles, but never expanded. Explicitly written nested structures (such as the middle layer of `A[A[A]]`) are same-line writings: they render as written and are not checked. The entity ultimately becomes both the start and end point of a cycle. For the two examples above, the final results are:

  ```
  A
  └─A(Terminus)
  B
  └─C
    └─B(Terminus)
  ```

## Further Understanding

To understand the principles behind the advanced usage, it's necessary to know the processing flow of the **Luming** parser.

**Luming** is a simple descriptive language, not a full runtime environment. It does not have true variables, functions, or lifecycle mechanisms. Its processing flow can be divided into the following stages:

**Text Parsing**: The **Luming** parser first parses the input text line by line, identifying entity names, hierarchical relationships, style modifications, and other elements from each line, and converts the source code into the parser's own internal data structures.

When subsequent lines contain the same entity name, **Luming** merges them into the existing data structure according to specific rules. The two basic rules are: **multiple writings within one line do not override each other (parallel within a line)**, and **re-descriptions of the same entity across lines follow document order, the later one winning (cross-line override)**. For detailed handling rules, please refer to [the documentation](./docs/parse-rule.en.md).

**Copy Generation**: After parsing completes, the renderer composes the whole document into a **single page root** — one `.luming` document is exactly one page. Top-level layout units are determined in document order: a structure line contributes a top-level unit if any of its top-level subjects has not been placed by an earlier line; a multi-subject line whose subjects are all placed **replaces as a whole** the unit it revises (e.g. `A / B` followed by `A + B`); a single-subject line for an already-placed entity is only recorded as a declaration. Multiple disjoint top-level units **flow vertically** into the same page in document order (the language has no "scene switch" syntax, and the output never splits into scenes). Bare references (no written interior) fetch a fallback definition from the entity's declarations; an entity recurring on the ancestor chain is truncated into a terminus.

**Output**: the renderer turns the instance tree into a single-file HTML document — visual mode adds the default look, pure mode emits only explicit styles plus layout-essential properties.

Therefore, **Luming**'s text parsing has no situation where 'a later-line definition overrides properties of a copy that already existed in an earlier line' — copy properties are not produced line by line at render time and then modified by later lines. **Luming** reads all lines first, completes the merge, and then expands all top-level units in a single pass. The merge-stage rules are: **multiple writings within one line do not override each other and render at their written positions; re-descriptions of the same entity across lines follow document order, the later one winning**; styles merge per property (for the same property, the later one wins), and inline style anchors bind to their occurrence position and take priority over entity-level styles.

## Rule Tolerance

**Luming** establishes some tolerant syntax rules to improve user input efficiency and its own error resilience:

- Any number of spaces or tabs are treated as a single space syntactically, enhancing the formatting capabilities of **Luming** documents. Spaces around relationship operators are also optional.

- Entities arranged horizontally need to be connected with `+`. However, if they are within `[]` at the same level and there are no other operators that could cause ambiguity, the `+` can be omitted. For example: `A[B C[D E]]` is equivalent to `A [ B + C [ D + E ] ]`. Spaces are still required for separation; otherwise, `BC` would be interpreted as another entity name.

- Styles must start with `:` and end with `;`; the final `;` cannot be omitted. One style block may contain several `<style>;` units, e.g. `A: bg #fda; 70;`; in `A: bg #fda; 70` the `70` is structure, not style. Content after `;` up to the next `Name:` or end of line is structure, e.g. `A: bg #fda;/Footer`, `List [Item: bg #99f; Item Item]`, `List [A: bg; B: bg;]`.

## Best Practices

- Always start defining the interface structure from the single bottom-most entity, avoiding overly generic names (like Container, Wrapper), to improve readability and maintainability.

- Avoid arranging layout based on line order. Use explicit relationship expressions (like `/`, `+`, `[]`) to define hierarchical and layout relationships for enhanced structural clarity. Avoid undefined parser behavior.

- When defining styles for the same entity, try to do so on the same line or adjacent lines to avoid confusion caused by subsequent lines overriding previous ones.

- Although **Luming** explicitly defines the handling rules for circular references, complex hierarchical relationships like circular references should still be avoided, as they generally do not conform to standard interface structure design principles.

- Prefer using explicit containment `[]` to define component hierarchies rather than relying on `()` to forcibly adjust layout priority, for maximum compatibility with the compilation results.

- Minimize the excessive use of CSS styles; try to use preset style classes or abbreviations, and especially avoid using selectors. Pursuing detailed visual effects is not **Luming**'s strength; users should consider professional design tools like Sketch or Figma for visual design.

# Syntax v0.2

![TODO](./img/todo.svg)

Add syntax for images and inner text of entities.

# Syntax v0.3

![TODO](./img/todo.svg)

Add conditional display syntax.

# Usage

<span style='color: #ffb464; font-weight: bold;'>**Luming**</span> provides the command-line tool `lum`, which compiles `.luming` text to HTML. Command behavior is **fixed**: the same command with the same input always produces the same output. It never probes the environment for tool directories or changes formats based on the environment; pass an explicit option when another location is needed.

The CLI is published on npm as **`luming-say`** and installs the command **`lum`**:

The package exposes a command-line entry (`bin`) only; it has no `main` / `types` and does
not promise a programmatic API. Other programs should invoke the `lum` command (or pipe
through it) rather than `import` / `require` the package.

```bash
npx luming-say g -i page.luming --html -o page.html   # run without installing
npm install -g luming-say                             # global install
lum g -i page.luming --html -o page.html              # afterwards
```

To build and try the CLI from this repository:

```bash
npm install
npm run build
node dist/cli.js g -i examples/quickstart.luming --html -o quickstart.html
node dist/cli.js preview examples/quickstart.luming
```

`examples/` contains the `.luming` sources and visual-mode preview artifacts.

## Command Reference

| Command                                            | Purpose                                                                                                 |
| -------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| `lum preview <input.luming>`                       | Compile to a complete visual HTML document, write it to a temp file, and open it in the default browser |
| `lum g -i <input> [-o <output>] [--pure] [--html]` | Compile to HTML; the fragment goes to stdout by default                                                 |
| `lum generate ...`                                 | Identical to `lum g`                                                                                    |
| `lum skill install [--path <tool-root>] [--force]` | Install the luming skill                                                                                |
| `lum skill remove [--path <tool-root>] [--all]`    | Remove the luming skill                                                                                 |
| `lum --version` / `lum -V`                         | Print the version                                                                                       |
| `lum --help` / `lum -h`                            | Print help                                                                                              |

### `lum g`

Compiles a document to HTML.

- `-i, --input <path>`: input file; reads **stdin** when omitted. The extension is not
  checked — any text readable as UTF-8 is parsed.

- `-o, --output <path>`: output file; writes **stdout** when omitted, so `lum g` works as a
  pipe filter inside other programs (for example as a Markdown component). `-o` must not
  resolve to the same file as `-i` (including hard links and symbolic links); the command
  refuses to run rather than overwrite the source document.

- `--pure`: pure mode. Visual mode is the default.

- `--html`: wrap the fragment in a complete HTML document (`<!doctype html>`, `<head>`,
  `<body>`) that a browser can open directly. It is still a single file with inline CSS.

- `--framework`: **removed**. Luming emits HTML only; it does not generate Vue / React component code.

The two modes:

- **Visual mode (default)**: adds Luming's default look to every entity — level-colored
  borders, 8px radius, the Fluent layered shadow, Segoe UI, entity labels, and equal
  division for `+` row children. Explicit styles override these defaults. Suited to quick
  layout checks and Markdown previews.

- **Pure mode (`--pure`)**: emits only the styles you wrote — no borders, colors, shadows,
  padding, or labels. Only layout-essential `display: flex` / `flex-direction` is added.
  A complete document in pure mode also omits an empty `<style>` block; the page is still
  wrapped in `<div class="luming-page">` (see below), and a vertical group carrying multiple
  top-level units keeps its layout-essential flex properties.
  Suited to automation pipelines where the host project owns the final appearance.

Output is a `<div class="luming-page">` fragment by default (all CSS inlined). Diagnostics
go to **stderr** and never pollute the HTML on stdout.

### `lum preview`

Fixed behavior with no options: compile in visual mode to a complete HTML document, write it
to the system temp directory, open it in the default browser, and print the temp file path
to stdout. Input comes from the positional argument or stdin.

### `lum skill`

| Usage                           | Target                                                                    |
| ------------------------------- | ------------------------------------------------------------------------- |
| `lum skill install`             | `<project root>/.agents/skills/luming/SKILL.md`                           |
| `lum skill install --path .dsh` | `<project root>/.dsh/skills/luming/SKILL.md`                              |
| `lum skill remove`              | Delete the default `.agents` copy                                         |
| `lum skill remove --path .dsh`  | Delete the copy under that tool root                                      |
| `lum skill remove --all`        | Delete every `<dir>/skills/luming/SKILL.md` under first-level directories |

- **Project root**: the nearest ancestor containing `.git`; otherwise the current directory.

- `install` is idempotent (`Up to date`); differing content is refused unless `--force`.

- `remove` deletes only `skills/luming/SKILL.md` and prunes empty `luming/` and `skills/`
  directories; a missing copy prints `Not installed` and exits `0`.

- `--all` matches only `<dir>/skills/luming/SKILL.md`, does not recurse, and never deletes
  other skills or ordinary files; every match is treated as a luming-say installation remnant.

- No tool detection and no project/user scopes: the install location is decided solely by
  `--path`.

### Help and errors

- No arguments or `--help`: print help, exit code `0`.

- Unknown command, unknown option, extra argument, missing option value, missing input
  file: error on stderr, exit code `1`.

## Diagnostics and Exit Codes

Both `lum g` and `lum preview` print parse/compile diagnostics to **standard error** (the
preview HTML still embeds the diagnostic list):

- Exit code `0`: success, or warnings only;

- Exit code `1`: at least one `error`-level diagnostic (outputs are still written for
  inspection), or a runtime error such as invalid arguments or a missing input file.

A structure line that cannot be parsed is reported as an `error` (that line is skipped), and
an unrecognized style token is a `warning` (that token is dropped), so scripts can decide
whether the output is complete.

Expansion and nesting depth have implementation limits (currently an expansion depth of 1000,
200000 expanded nodes, and a nesting depth of 1000). Exceeding them produces an `error`
diagnostic and truncates the expansion / skips the line instead of exhausting memory or
crashing; the exact limits are implementation details and may change between versions.

# Integration Roadmap

Of the following capabilities, Skill Integration has landed; the rest are still planned (all TODO unless noted):

## Skill Integration: install the luming skill into any project

**Implemented.** This repository maintains a **luming skill** — a domain-knowledge file
for AI coding agents (syntax cheat sheet, authoring conventions, debugging guidance, and
how to recognize Luming layout snippets in conversation) — whose **canonical copy is**
**[skill/SKILL.md](skill/SKILL.md)**, the single source of truth. Update it whenever the
syntax or semantics change (see [AGENTS.md](AGENTS.md)).

The install location is decided **solely by the arguments**; no tool detection, so the same
command always behaves the same way:

```bash
lum skill install                       # <project root>/.agents/skills/luming/SKILL.md
lum skill install --path .dsh           # <project root>/.dsh/skills/luming/SKILL.md
lum skill install --path .claude        # <project root>/.claude/skills/luming/SKILL.md
lum skill remove                        # delete the default .agents copy
lum skill remove --path .dsh            # delete the copy under that tool root
lum skill remove --all                  # delete every */skills/luming/SKILL.md under first-level dirs
```

- **Project root**: the nearest ancestor containing `.git`; otherwise the current directory.

- `--path <tool-root>` names a **tool root** (such as `.dsh`); the command appends
  `skills/luming/SKILL.md` beneath it.
  If the target resolves outside the project root (an absolute path or `..`), a warning is
  printed to stderr, but the path is still used as given.

- `install` is idempotent (`Up to date`); differing content fails without `--force`.

- `remove` deletes only `skills/luming/SKILL.md` and prunes empty `luming/` and `skills/`
  directories; a missing copy prints `Not installed` and exits `0`.

- `remove --all` matches only `<dir>/skills/luming/SKILL.md`, does not recurse, and never
  deletes other skills or ordinary files. A match is treated as a luming-say artifact, to be
  confirmed by the user.

- There is no `--scope user`: the same command must not write to different locations based
  on the user environment. For a user-level install, run the command there or point
  `--path` at an absolute path.

> The original vision was "translate `.luming` into natural-language descriptions
> and hand them to a chat AI to generate code". The skill approach hands the syntax
> and conventions to the agent directly, completely — more reasonable and more
> efficient, so it replaces the former.

## Markdown Integration

![TODO](./img/todo.svg)

`lum g` reads stdin and writes stdout by default, so it already works as a filter in a
Markdown build pipeline:

```bash
cat page.luming | lum g            # visual-mode fragment for a Markdown preview
cat page.luming | lum g --pure     # pure-mode fragment; the host decides the look
```

Automatic translation of a ` ```luming ` fence (a build plugin calling `lum g`) is still
planned.

## Style Shorthand Extensions

![TODO](./img/todo.svg)

On top of the existing shorthands (`bg`, `rd`) and preset classes
(`tab`/`card`/`label`), gradually add shorthands for frequently used styles based
on real-world usage. Candidate directions: borders (`bd`), shadows, spacing,
font size/weight, width-height combos, etc. Add them one by one driven by actual
pain points when drawing pages, keeping the rule that every shorthand must expand
to valid CSS.

## Theme Syntax

![TODO](./img/todo.svg)

Once the style shorthands are rich enough, attempt **Theme** syntax: declare a
reusable style collection for a group of entities or a whole page — define once,
reference everywhere — to unify colors and overall look. Design goal: support
"swap one Theme, swap the whole look" without introducing selectors or scoping
complexity.

# Contributing

See [AGENTS.md](AGENTS.md) for the build, test, repository layout, change-log, and gh-pages deploy workflow, plus code conventions.

# About

<span style='color: #ffb464; font-weight: bold;'>**Luming** (路明)</span> the name itself carries a metaphor: The English word "**Luming**" can be understood as Luminous, while the Chinese characters <span style='color: #ffb464; font-weight: bold;'>路明</span> (Lù Míng) symbolize a bright roadway and a clear route,  wishing for light to illuminate your way forward. **Luming** outlines the contours of interface structures with text, providing designers with a kind of "visual thinking line." It is not a substitute for fine aesthetics, but an auxiliary tool — making the bridge between ideas, structure, and code lighter, more efficient, and easier to understand.
