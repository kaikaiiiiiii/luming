[简体中文](./style.md) | [English](./style.en.md)

## Luming's preset CSS shorthands

| Shorthand | Description      | Corresponding CSS property | Value string that follows                      |
| --------- | ---------------- | -------------------------- | ---------------------------------------------- |
| `bg`      | Background color | `background-color`         | css color code                                 |
| `rd`      | Rounded corners  | `border-radius`            | If no unit is given, px is added automatically |

There is no `bd` shorthand, because in preview mode Luming automatically adds a border to each entity so that the hierarchical relationship between entities is easy to distinguish. If you need a custom border style, you can use the CSS style modification syntax directly, for example: `A: border 1px solid #000;`.

## Luming's preset style classes

The three preset classes `tab` / `card` / `label` expand into concrete CSS properties. They can be combined with shorthands such as `bg` and `rd`; properties defined later override same-named properties of the preset class.

### `:tab;` — tab/pill

```css
{
    display: inline-block;
    padding: 4px 12px;
    border: 1px solid #cbd5e1;
    border-radius: 9999px;
    background-color: #f1f5f9;
    color: #334155;
}
```

### `:card;` — card

```css
{
    display: block;
    padding: 12px;
    border: 1px solid #e2e8f0;
    border-radius: 8px;
    background-color: #ffffff;
    box-shadow: 0 1px 3px rgba(0, 0, 0, 0.1);
}
```

### `:label;` — label text

```css
{
    display: inline-block;
    padding: 2px 8px;
    border: 1px solid #c7d2fe;
    border-radius: 4px;
    background-color: #eef2ff;
    color: #3730a3;
    font-size: 12px;
}
```

## Parentheses in style values

The values of `bg`, `rd`, and any CSS property can all contain **paired parentheses**, for example
`box-shadow 0 0 2px rgba(0, 0, 0, 0.2)`, `width calc(100% - 20px)`,
`background url(https://example.com/a.png)`. A `/`, `;`, or `+` inside the parentheses is not treated as a structure operator;
outside the parentheses, `/` and the like are still structure operators (`font 12px/1.5` cannot be written for now, see `docs/parse-rule.en.md` §8; write `font-size 12px; line-height 1.5;` instead).
