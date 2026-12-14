# Luming (路明) Design Finalization Summary

[简体中文](./design-notes.md) | [English](./design-notes.en.md)

> This document is a summary of the **final landing approach** for `ChatGPT-Luming_Lang_Design_Discuss.md`
> (the 16,588-line archive of the design discussion). That archive overturns earlier designs many times
> over; this document records only the conclusions that **still held** when the discussion ended.
> Superseded intermediate designs are collected in the "Deprecated Design Register" at the end to
> prevent regression. The citation format `(L####)` refers to archive line numbers.
>
> Status: **v0.1 finalized (option two model: parallel within a line + cross-line override)**. The
> authoritative document for the formal semantics is `docs/parse-rule.en.md` (it describes the
> interpreter as implemented); this document preserves the decision trail and the deprecated designs to
> prevent regression. Item 1 under "Remaining Open Questions" at the end was closed by the
> finalization; the rest still need to be handled in later versions.

---

## 1. Positioning and design philosophy (retained to the end)

- **Positioning in one sentence**: a declarative UI DSL / declarative layout language that compiles to
  a component tree (L15181-15190, L11513-11516). It is not an HTML shorthand, not a substitute for
  design tools, and not responsible for high-fidelity visuals.
- **Origin**: design-graphic formats are unfriendly to AI, and every tool route (Figma / Penpot /
  Inkscape / SVG / HTML sketches) was abandoned (L4-13, L804-808), so the decision was to build a
  "simplified design language in the manner of mermaid/markdown".
- **Core philosophy** (L1314-1348, L4341-4360, etc.):
  1. **Structure first**: describe the structure tree and spatial relations, not visual styling.
  2. **No ambiguity**: one input always has exactly one parse result; ambiguity is an error, never a
     guess.
  3. **Reversibility**: DSL → intermediate structure → DSL must round-trip; otherwise it is only a
     prompt format and not a language.
  4. **Restraint**: do not turn a layout DSL into another programming language for the sake of
     theoretical purity (L15589).
  5. **Separation of semantics and implementation**: the language layer defines layout semantics only;
     whether a container is materialized as a DOM node is decided by the render target
     ("Implementation-dependent materialization", L11128-11134).
- **Explicit non-goals** (v1 Non-Goals, L1233-1239, L8676-8684): responsiveness/media queries,
  component logic, data flow, selectors, interaction, animation, CSS-like selector systems.

### 1.1 Core axiom: sketch first (user ruling, 2026-11-06)

> **Luming's semantics follow the drawing gesture, not programming semantics. A name is only a label on
> paper — the first careful drawing is "definition by example"; a same-named empty box afterwards is a
> "copy"; redrawing is an "override"; and siblings within one gesture do not override one another. Any
> ambiguity that could only be removed by a distinction of the "declaration / instance / type" kind is never
> resolved through syntax: either the gesture convention yields a single interpretation, or the
> construct is rejected with an error. Better to add error rules later (forbidding certain flexibility)
> than to distinguish definitions from instances at the syntax level.**

Ruling background: the designer explicitly refused to turn Luming into a language that requires
declaring "variables, functions, types" — such a language solves precise problems but carries a learning
cost (the very reason Python/JS chose dynamic variables). The design imitates a designer writing and
sketching on paper: the first panel is drawn with its interior in detail, while an identical second panel
is drawn only as an empty box of the same size, conveying "repeat" through size and spatial position; in
Sketch this is simply ctrl+c v v v v v — at no point is anything declared.

With that, the earlier "question of what a name denotes" (does a name mean a class or a position? does
semantics live in the text or in the picture? see §9.0) is formally **closed**: the choice is neither
class nor position but "paper" — semantics live in the final picture, and the text is an incremental
drawing calculus over that picture. This is not one of the two answers; it cancels the question itself.

**Gesture → semantics mapping** (every row is a re-characterization of an existing v0.1 clause; behavior
is unchanged):

| The designer's gesture | Luming semantics (already implemented) |
| --- | --- |
| Draw one in detail, then draw a same-named empty box = copy (ctrl+c v v v) | Bare-reference fallback: take the last declaration made earlier for that entity |
| Redraw an entity = revision | Cross-line override (the later line wins; it can reach past a line's written structure) |
| Sibling structure under one stroke = one gesture | Parallel within a line (no mutual override; presented at the written positions) |
| Draw a box pointing at something already drawn = paper is finite | Recursive truncation (Terminus) |
| Put pen to a box and color it = draw on that box | An inline style anchor binds to a position (instance level) |
| The current way an entity is drawn = the last drawing wins | Entity-level style/structure cascades by property and line order |
| One sheet of paper = one picture | A single page root (§3.1, no scene division) |

**Derived constraints**:

1. v0.2 `content`/images, Theme, and skill teaching are all designed under the gesture convention and
   introduce no declaration syntax (e.g. `Item: content "苹果"` within a line draws on that box, whereas
   a standalone line is that entity's current way of being drawn).
2. The "error-rule list" is the enforcement mechanism of this axiom — a cumulative list of forbidden
   flexibility. Current rules: structure operators banned in the style area, `()` cannot be styled,
   binding a style to a layout group is an error. Candidates (pending real-use feedback): partially
   overlapping relation lines (`A / B` followed by `C / A`) should error or warn; warn when a unit that
   a line replaces wholesale contains an entity that appears nowhere else (today it disappears
   silently).
3. Known tension (recorded, not reopened): `List [Item[Icon] Item Item]` — a bare copy on the same line
   = an empty box (frozen as "parallel within a line"), whereas pure visual intuition would read it as
   repeat. The canonical workflow is "define in detail on a line of its own (or earlier), reference the
   copies by bare name" — writing both on one line is itself the abbreviated form.

## 2. Structure syntax (final form)

### 2.1 Operators and parse order

Parse order within one line (finalized at L15887-15923):

1. **`[]` containment**: `B [ A / C ]` establishes B's containment of the inner expression (a tree
   relation).
2. **`()` grouping**: creates an **anonymous layout group** and changes the binding scope of the inner
   expression.
3. **`/` vertical split**: splits the current level into vertically stacked layout units (the outer
   level).
4. **`+` horizontal arrangement**: inside each vertical group, elements are arranged horizontally
   (within the group).

That is, `A / B + C + D / E` ≡ `A / (B + C + D) / E`; for the parse steps of `A + B / (C / D [ E + F ])`
see L15965-16025.

- The semantics of `()` is "layout-operator precedence", and it **produces no DOM node that necessarily
  exists**; a Flex implementation may materialize an anonymous container, while a Grid implementation
  can dissolve it directly (L11045, L16245-16249). `()` cannot be styled: `(A + B): bg red;` is illegal
  (L8495-8500, L6312).
- Inside `[]`, **a space may omit `+`** (implicit horizontal arrangement): `A [ B C ]` ≡ `A [ B + C ]`;
  `A[B C[D E]]` ≡ `A [ B + C [ D + E ] ]` (L3874, L16335-16346). Outside `[]` a space is never a
  structure operator (L3697), and `+` must be written explicitly at the top level.
- Both earlier proposals — "`/` binds tighter than `+`" and "plain left associativity, no precedence
  difference" — were rejected (the four-quadrant stress test `A + B / C + D` failed, L4304-4377); the
  layout-group model above was adopted instead.
- Newlines carry no structural semantics; the equivalence of multiple lines comes from relation merging
  (see §4), not from line-order layout.

### 2.2 The two structural relations (a basic principle written into the v1 semantics document)

> **Luming has exactly two structural relations: Containment (a tree relation) and Layout Order (an
> ordered layout group, arranged at the same level). The former constitutes the hierarchy tree, the
> latter an ordered same-level layout.** (L15879-15883)

- `A + B + C` declares "A, B, and C belong to one and the same horizontal layout group, in the order
  A → B → C"; it is not a pairwise relation.
- `A [B / C]` declares containment (A contains B and C) together with the vertical layout group of B/C.
- Semantically these are layout groups; in an implementation they may be recorded as chains, but that
  is a compilation detail, not the IR structure (L15832-15836, L16253-16283).

### 2.3 Style syntax

- `Name: token; token; ...`: starts with `:`, separates with `;`, and the last `;` may be omitted at end
  of line (L7121-7130).
- **Structural operators are forbidden in the property area**: `+ / () []` must not appear in style
  values (L8590-8599).
- **Relaxation of 2026-11-27 (within the scope of the user task "clear the engineering debt")**:
  **paired parentheses** in a style value become part of the value (`rgba(...)`, `calc(...)`, `url(...)`
  can be written directly); `+ / [ ]` outside parentheses and an unmatched `)` still end the style
  area. Rationale: CSS function values occur frequently, and a standalone style line is scanned as a
  style area in the same way and cannot sidestep the rule, so this is a practicality relaxation under
  "sketch first". Normative text: `README.zh-CN.md` §样式 and `docs/parse-rule.en.md` §2.1/§5.
- **`:` binds only to the nearest styleable Identifier** (L8552-8566, L6800-6805); binding to a layout
  group (e.g. `Item + (Item + Item): bg red`) is a direct error (L6887).
- Style tokens: preset abbreviations (`bg`, `rd`, etc.), preset classes (`tab`/`card`/`label`), bare
  numbers/percentages (width), and full CSS property pairs. The `*` repeat shorthand does not enter v1
  (L7132-7134).
- The five error conditions are listed at L8603-8612.

## 3. Entities, instances, and style scopes

- **Entity (template)**: a structural definition unit identified by a name, holding a default style set
  and a default child-structure list; the entity itself is not rendered directly. **Template
  registration and instance generation are two completely different phases** (L14383-14388).
- **Instance (copy)**: an entity that appears in a relation expression generates one instance at each
  position. `List [Item Item Item]` = three instances of the same entity (L6549-6554).
- **Three levels of style scope** (L6609-6649):
  1. **Type level**: `Item: bg red;` applies to all instances of that entity.
  2. **Position level (within a line)**: in `List [Item: bg #99f; Item Item]`, `:` binds to the nearest
     Identifier and applies only to that one instance at that position.
  3. Precedence principle: **the template supplies default values, and an explicit instance definition
     takes priority** (L15459) — the inline `#99f` and the type-level `Item: bg #f99;` each take effect:
     the first instance is `#99f`, the rest are `#f99`.
- Instances cannot be named and cannot be referenced; inline style is the maximum tolerance at instance
  granularity (L12889). nth-child / selectors are not supported (L6893-6945).

## 4. Multi-line declarations and override semantics (the constraint-set model)

Final model (L15621-15752, L16564-16586):

- **One line of structure expression = one declaration of a set of layout constraints**, establishing
  relations for **all** entities in that line, not only for the leading one.
- **The parent in a containment relation is unique, and the parent→children list is override-style**:
  among child-relation declarations of the same parent entity, later declarations override the
  conflicting part. `Main[Tabs / Content]` followed by `Main[Good Bad]` → `Main[Good Bad]`.
- **The child→parent mapping is not unique**: every mapping generates an instance of the child.
  `Page [ Content ]` + `Main [ Content ]` = two instances of Content (L12693).
- Repeating the same name within a line (`List [Item Item Item]`) = multiple instances, not an
  override.
- A single line `Name` with no relations: if that entity already exists and has an owner, the line
  provides no new information and does not render on its own; only "parentless entities" (never
  contained by any `[]`) become scenes of their own, in first-appearance order (L12877-12885).
- What must be retained is only **declaration-source/priority information** (such as which instance
  position an inline style belongs to); that is semantic data, not an effort to preserve the AST
  (L16564-16582).

## 5. Expansion and cycles (formal semantics)

The formal draft of the "Luming v1 Recursive Expansion Rules" (L14036-14199):

- **Terminology**:
  - **Template**: the structural definition unit produced by the first declaration of a name (default
    style set + default child-structure list); it is not rendered directly.
  - **Explicit child node**: a child structure written directly in the source through nesting syntax.
  - **Template child node**: a child node produced during expansion from the template's default child
    list.
- **Expansion model**: two phases — ① build phase: build the template table, record override-style
  parent→child relations, accumulate styles, and generate no instances; ② expand phase: recursively
  expand from all "parentless templates" to generate the instance tree (L14084-14095).
- **Cycle control (fixed point / path stack scheme)** (L14099-14124; option three of three was adopted,
  L13410):
  - during expansion, maintain a path stack `path = [T1..Tn]`;
  - if child node C is an **explicit** child node → expansion is always allowed (explicit structure
    always takes priority and is preserved in full, L14128-14168);
  - if C is a **template** child node and its template name is already on the path stack → generate the
    instance but do not expand its children (**terminus**);
  - otherwise expand normally.
- **Terminus**: still rendered normally, styles still take effect, only expansion stops; there is no
  special visual marker (L14172-14180).
- Properties: deterministic, finite, explicit-first, template-safe, independent of any maximum depth,
  with no runtime state (L14184-14193).
- A cyclic reference is not an error; both "the template graph must be a DAG" and "limit the maximum
  depth" were rejected (L13165, L13098, L13252).
- **Note**: the literal clause above, "explicit child node → expansion is always allowed", was
  corrected by the ruling in §9.1 — the terminus is the bare child node that hits the path itself, not
  an extra copy generated alongside it; the check range is the current ancestor chain. The final clause
  follows the closure in §9.1.

## 6. Compilation architecture (final form)

- **The parser does not need to keep a complete AST** (L16376-16588): the source is not a serialization
  of an AST but a declaration of the layout relation model. The parser's job is **to turn DSL
  declarations into normalized Entity / Relation / Style records** (a relation table / relation graph),
  and the render phase then rebuilds the layout structure.
- The same long expression written on one line and broken across several lines produces **exactly the
  same relation records**, and the two are therefore naturally equivalent (L16465-16508).
- **Three-layer compilation** (L14410-14505):
  1. Parser: syntax → structural records (recursive descent, hand-written tokenizer, indifferent to any
     target framework);
  2. Semantic Builder: template registration, parent-child relation construction, style merging, cycle
     control → TemplateRegistry + InstanceTree;
  3. Target Generator: `generateHTML(tree) / generateVue(tree) / generateReact(tree)`; plugins are
     function tables, not a Webpack-style plugin system.
- **Pipeline**: Source → Parser → Entity/Relation/Style records → Resolve → layout tree → Renderer
  (L16352-16364).
- **Read in line by line + render in a single pass**: everything is read in, merged, and then expanded
  in one pass; there is no "modify a previous copy in real time while a line renders" (L13157-13198,
  L16564). Purely static, no runtime.
- **Renderer strategy**: layout-group semantics map preferentially onto **CSS Grid** (which can dissolve
  `()` and cross-level layouts with no extra containers), with Flex as the comparison implementation
  that needs anonymous containers (L10869-11044, L11244).
- AST/IR layering: the AST answers "what the source wrote", the Layout IR answers "what the page
  structure looks like" (L16084-16210); in engineering practice this can be simplified to producing
  relation records directly (L16388-16586).

## 7. Naming and version

- Name: **路明 / Luming** — the association with neon tubing outlining a wireframe; Luming ≈ a variant of
  Luminous; the Chinese 路明 evokes a path of light (L9450-9465, L9977-10008).
- v1 already includes the `type` / `content` modifiers for expressing images and text
  (`Logo: type Image; src 'logo.png';`, `Title: type Text; content "...";`), and the structural
  hierarchy is still uniformly boxes (L10768-10790). Note: the README currently places images/text in
  the v0.2 TODO; the two places need to be aligned.
- Symbols from the early discussion such as `::` (exclusive display) and `>` (activate/relate) did not
  enter the v1 syntax freeze list.

## 8. Deprecated Design Register (to prevent regression)

| Deprecated design | Superseded by |
| --- | --- |
| Tool routes such as Figma/Penpot/Inkscape/SVG/HTML sketches | A self-built textual DSL (L62-808) |
| Tree-style v0 in which indentation = hierarchy | Operator expressions (L891-1043) |
| `::` for horizontal | `+` (`::` was once repurposed to mean exclusivity, and ultimately did not enter v1) (L1733, L3244) |
| `{}` vertical/horizontal container blocks, ASCII block diagrams | `()` grouping + operators (L2329-2440) |
| The node-property model "layout is an arrangement strategy (a property)" | The expression/layout-group model (L1534-1624) |
| Single-character names, adjacent characters concatenated by default | Multi-character names + space/`+` separation (L3250-3601) |
| A space acting as a structure operator outside `[]` | A space is never a structure operator (L3697) |
| `/` binding tighter than `+`; or plain left associativity with no precedence | The layout-group model: `/` splits the outer level, `+` arranges within a group (L4304-4377, L15912) |
| Newlines carrying vertical structure | Newlines have no structural semantics (L4528-4584) |
| "Always let later lines override earlier ones + pull in unowned elements" | Only relation declarations override; unowned elements do not migrate (L11879 → L12396-12399) |
| Erroring on cyclic references / a mandatory DAG / depth-limited truncation | Fixed-point path-stack expansion + Terminus (L13165-13443) |
| "Truncate as soon as a template appears" (which would squash `A[A[A]]` to two levels) | The explicit/template child-node distinction (L13769-13893) |
| Forcing everything to be named, banning anonymous parentheses | Keep `()`, anonymous groups are not styleable (L6035-6060) |
| Complete AST persistence | A relation record table (L16376-16588) |
| A Babel/Webpack-style plugin system | A generator function table (L14509-14533) |
| Flex as the default render target | Grid as default (L11036-11040) |
| An instance destruction/lifecycle mechanism | Read everything in one pass and render once; old instances are left dangling and not destroyed (L12748-12813) |

## 9. Remaining open questions (undecided in the discussion archive; require user arbitration)

0. **Core conflict: the identity of the container assertion — template-level override or position-level
   presentation** (**closed 2026-11-06**: the user ruled out any syntax-level definition/instance
   distinction, requiring disambiguation by gesture convention under the "sketch first" axiom and an
   error on ambiguity, see §1.1; what follows is the decision trail):

   Three existing rules cannot hold simultaneously for nested same-name / same-line same-name
   containers: ① the pre-expansion check (truncating recursion); ② split equivalence (a long line ≡
   split into multiple lines); ③ later-definition override.
   From ②+③: `A[A[A]]` is split into two `A[A]` lines and then overridden into one, rendering two
   levels, and the written structure is lost.
   If "full presentation of the template" is added (preserving the written structure at position
   level), then under `A[B]+A[C]`: position level → `A[B]+A[C]`; template level → `A[C]+A[C]`;
   merged → undefined (shelved in the archive).

   **Sharp form**: rule ② (unconditional split equivalence) + rule ③ (unconditional later override) ⇒
   the written structure necessarily is not preserved; preserving it requires weakening ② or ③.

   **Root cause (the user's additional characterization)**: the conflict belongs to a fourth, implicit
   rule — Luming is a batch model that "reads everything in and renders it uniformly", not a program
   executing line by line. Under line-by-line execution, writing `A[D]` after `A[B]+A[C]` would involve
   no conflict at all: an already-rendered position is not revised retroactively, and `A[D]` only
   affects future instances — the visible outcome of that thought experiment coincides exactly with P,
   which is P's strongest argument. But the batch model cannot be given up: forward references (the
   quickstart's line 1 uses Content, which is only defined on line 2; in `A[B]`+`B[A]`, B is used
   before it is filled), the "no runtime" decision (L12748-12813, L14193), and single line ≡ split
   lines equivalence all depend on it. The conflict can therefore only be resolved statically inside
   the batch: **P = "capture at write time" within the batch model** — a positional assertion inherently
   carries its own write time (it cannot be revised retroactively), while the overridable domains (the
   template default pool / top-level relations / styles) are won by the later one in document order.
   Batch ≠ order-independent: the earlier design's "order independence" (L3121-3189) was already
   implicitly negated by rule ③, and P makes that explicit by domain.

   **User ruling (leaning toward P)**: the language serves human vision, and the rendered code should
   match the visual presentation; the split logic originally existed only to make parsing easy to
   implement, and should be changed or abolished. Three residual rules: ① recursive truncation; ② the
   template is presented as written; ③ later override without an error.

   **Final clause (option two: parallel within a line + cross-line override, decided by the user on
   2026-10-29)**: the user's four trade-offs: ① keep recursive truncation; ② keep later override; ③
   abandon the split rule (the source of all conflicts); ④ reject the "instance-level/entity-level"
   two-layer model (a standalone assertion line might not render, violating WYSIWYG; it would require an
   extra flag). After the consequences were made explicit — A[A[A]] converging to two levels,
   Row[Col[Titles]+Col[Body]] becoming two homogeneous columns, and so on — the user switched to
   **option two**: declarations within one line have no order among themselves and are presented exactly
   as written at their positions; re-describing the same entity across lines is won by the later line in
   line order (and may override written content from within a line). For the detailed clauses see
   `docs/parse-rule.en.md` (the authoritative document); design-notes keeps the decision trail: v1
   (positions not overridable) → v2 (line boundary) → v3 (two-layer assertions, rejected) → v4 (pure
   cascade, replaced by option two) → **finalized = option two**.

   Points of the finalized clause:
   - **Parallel within a line**: multiple inner declarations of the same entity within one line do not
     override one another; each binds to its own written position (`A[A[A]]` = three levels,
     `Row [ Col[Titles] + Col[Body] ]` = two different columns, `List [Item[Icon] Item Item]` = only the
     first item contains Icon).
   - **Cross-line override**: re-declaring across lines is won by the later line in line order, and may
     override written content from an earlier line (`A[B]` line + `A[C]` line → `A[C]`; quickstart +
     `Main[Good Bad]` → Good Bad wins).
   - **Scene selection**: the first placement in document order establishes a scene; a multi-entity
     relation line whose top-level entities are all already placed replaces the existing scene (a
     whole-line replacement); a single-entity line for an already-placed entity is a declaration only.
   - **Recursive truncation**: a bare reference checks the ancestor chain before the definition is
     expanded, and on a hit the node itself is the terminus; written positions within a line are
     rendered as written and are not checked.
   - **Entity-level definition pool**: on bare-position fallback, only declarations **earlier than the
     scene line** are taken (declarations on the same line do not enter the pool).
   - The style system is unchanged: entity level cascades by property, and inline anchors bind to the
     nearest Identifier and take precedence over entity level.
   - Diagnostic: the same entity's inner structure declared more than once → warning.
   - Undecided edge: partially overlapping relation lines (`A / B` followed by `C / A`) are currently
     treated as a new top-level unit.
   - **Supplementary ruling of 2026-11-02 (user)**: one document is one page, and the output is
     **exactly one page root**; there must be no "scene" division — the language has no scene
     switch/end syntax, and multiple scenes are a pseudo-concept leaking from the implementation layer
      into the interface. Surviving top-level units are composed vertically in document order into the
      single root; the compiler implements this as `composePageRoot`, and the playground drops the scene
      annotation. A further cleanup on 2026-12-13 removed the `scenes` / `roots` fields: `CompileResult`
      now exposes only `page` and `unitLineNumbers` (one input = one page; see parse-rule §3.1).

   Case matrix (all pass under draft P):

   | Case | P result |
   | --- | --- |
   | `A[A]` | `A └ A(terminus)` two levels |
   | `A[A[A]]` | `A └ A └ A(terminus)` three levels, written form intact |
   | `A[B]`+`B[A]` | `A └ B └ A(terminus)` |
   | `B[C]`+`C[B]` | `B └ C └ B(terminus)` |
   | `list[item item item]`+`item[list]` | `list[item[list(terminus)]×3]` |
   | `Page[Content]`+`Main[Content]`+`Content[Icon]` | two complete copies |
   | `A / B`+`A + B` | one scene `A + B` |
   | quickstart single line ≡ three-line split | equivalence holds (when no later same-name container line follows) |
   | `List [Item[Icon] Item Item]` | only the first item contains Icon (parallel within a line) |
   | `A[B]` line + `A[C]` line | `A[C]` (cross-line override) |
   | `Row [ Col[Titles] + Col[Body] ]` | two different columns (parallel within a line) |
   | `Main [Left + Right]` + `Main [L + M + R]` | three columns (cross-line override) |
   | quickstart + `Main [ Good Bad ]` | Good Bad wins (cross-line override reaching into a line) |
   | `A[A[A]]` | `A └ A └ A(terminus)` three levels (parallel within a line) |

1. **The number of levels of `A[A]` and the precision of the expansion check** (merged into the P clauses
   of §9.0):
   - **Ruled**: `A[A]` = two levels (`A └ A(terminus)`) — the repeated entity itself renders as the
     terminus, and no extra terminus copy is generated. The two figures in the README remain correct;
     the literal clause of archive test 1 (L13901-13919) is corrected accordingly.
   - **Ruled**: the check range is the **current expansion path (the ancestor chain, including the
     root)**, not global uniqueness across the whole document. Rationale: the rule's only purpose is to
     truncate recursion, not to maintain a single global instance of any presentation (which does not
     match the reality of page structure).
   - **Ruled (in line with the P direction)**: the check target is the **bare child node** (one that
     needs the template's default child structure); a position with written content is rendered as
     written and is not checked. `A[A[A]]` is three levels.
2. **"Scene" division in the constraint model (historical)**: when both `Main [ A ]` and `Other / Main [ B ]` survive,
   does Main render once (with B as its child, the latter line overriding) or as one instance in each of
   the two positions? The ordering of "parentless entities" and the choice of entry file in generation
   mode were once undecided. The "scene" concept was retired on 2026-11-02, the `scenes` field was removed
   on 2026-12-13, and generation mode has been removed, so this item no longer applies.
3. **The exact granularity of override**: `B [ A ]` followed by `B / C` (the new line writes no `[]`) —
   does B's child structure keep A? Under the constraint model the tendency is to keep it (the second
   line declares only a same-level relation); this needs to be written as an explicit clause.
4. **The boundary between the style area and the structure area**: the README's "rule tolerance"
   promises `A: bg #fda;/Footer` (style followed by structure), but a style value and the `/` separator
   are ambiguous (`bg #fda/Footer`). A precise grammar is needed: the end condition of an inline style,
   and the rules for when a value contains characters such as `(`, `,`, `/` (`rgba(...)`,
   `cubic-bezier(...)`, pseudo-classes). (Partially resolved 2026-11-27: **paired parentheses** inside
   a value are relaxed, see §2.3; the ambiguity of `/` outside parentheses is still open.)
5. **Binding direction of inline styles**: `Item + Item: bg red` binds to the second (the nearest) Item —
   the README does not state this; the clause "`:` binds to the nearest preceding Identifier" needs
   confirmation.
6. **The renderer's default target**: Grid (the discussion conclusion) or Flex (the old implementation /
   the README's current state).
7. **v0.2 content ownership**: per the discussion, the `type`/`content` modifiers should belong to v1,
   but the README still marks them as a v0.2 TODO; this needs to be aligned.
8. **Completing the name rules**: reserved words (whether `bg`/`tab`/`card`/`label` may be entity names)
   and case sensitivity — undecided in the discussion.
