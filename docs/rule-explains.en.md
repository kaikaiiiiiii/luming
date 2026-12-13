# Extended Explanation of Override and Merge

[简体中文](./rule-explains.md) | [English](./rule-explains.en.md)

This document expands on the model behind "Advanced Usage - Subsequent Definitions Override Previous Definitions" in the README.
The complete rules are in `docs/parse-rule.en.md`.

## Why "subsequent definitions override" only takes effect across lines

Luming is a batch language: all lines are read in, merged, and then rendered in a single pass. "Override" therefore happens
**between declarations**, and the order of declarations carries meaning only across different lines — **the structure written on
a single line is one complete expression, with no ordering inside it**. This gives two orthogonal rules:

1. **Parallel within a line**: multiple writings within the same line do not override each other; each is rendered as written, at its position.
2. **Cross-line override**: re-descriptions of the same entity by different lines follow document order, the later line overriding the earlier one.

## Two contrasts

Parallel within a line — the two columns render as they are written:

```
Row [ Col [ Titles ] + Col [ Body ] ]
```

Cross-line override — the later layout replaces, as a whole line, the top-level unit written earlier:

```
A / B
A + B
```

The result is the page root `A + B`.

## Cross-line override can reach past content written inline

```
Header / Sidebar + Main [ Tabs / Content ] / Footer
Main [ Good Bad ]
```

The second line is a re-description of the interior of Main, so the interior of Main is Good Bad everywhere.
Key point: `Main [ Tabs / Content ]` on the first line is not "a private definition of Main" but one declaration
of Main's interior structure; the later line's declaration overrides it by line order.
(This semantics differs from the style system's: an inline **style** anchor binds to the instance position and takes
priority over entity-level styles, because styles are per-property local modifications while interior structure is a whole-value replacement.)

## The equivalence boundary between a single line and split lines

When there are no multiple interior declarations for the same entity, a long single-line expression and the same expression split across lines are strictly equivalent
(they produce the same declaration set and the same scene). When multiple declarations exist, the two may differ:

```
A[A[A]]          ≡  A[A]
                    A[A]      ← split apart, this becomes cross-line override and renders two levels
(single line: parallel within a line, renders three levels)
```
