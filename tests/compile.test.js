const { test } = require("node:test");
const assert = require("node:assert");
const { compile } = require("../dist/src/compile.js");
const { pageOf, pageTrees } = require("./helpers.js");

test("acceptance: recursion truncation family", () => {
    assert.deepEqual(pageOf("A[A]"), ["A\n  A!"]);
    assert.deepEqual(pageOf("A[A[A]]"), ["A\n  A\n    A!"]);
    assert.deepEqual(pageOf("A[B]\nB[A]"), ["A\n  B\n    A!"]);
    assert.deepEqual(pageOf("B[C]\nC[B]"), ["B\n  C\n    B!"]);
    assert.deepEqual(pageOf("list [item item item]\nitem [list]"), [
        "list\n  (+)\n    item\n      list!\n    item\n      list!\n    item\n      list!",
    ]);
});

test("acceptance: shared entity produces full independent copies on one page", () => {
    assert.deepEqual(pageOf("Page [ Content ]\nMain [ Content ]\nContent [ Icon ]"), [
        "(/)\n  Page\n    Content\n      Icon\n  Main\n    Content\n      Icon",
    ]);
});

test("acceptance: cross-line override reaches into written interiors", () => {
    assert.deepEqual(
        pageOf("Header / Sidebar + Main [ Tabs / Content ] / Footer\nMain [ Good Bad ]"),
        ["(/)\n  Header\n  (+)\n    Sidebar\n    Main\n      (+)\n        Good\n        Bad\n  Footer"]
    );
});

test("acceptance: same-line declarations are parallel, later lines override", () => {
    assert.deepEqual(pageOf("Row [ Col[Titles] + Col[Body] ]"), [
        "Row\n  (+)\n    Col\n      Titles\n    Col\n      Body",
    ]);
    assert.deepEqual(pageOf("Row [ Col[Titles] + Col[Body] ]\nCol [Common]"), [
        "Row\n  (+)\n    Col\n      Common\n    Col\n      Common",
    ]);
    assert.deepEqual(pageOf("A[B]\nA[C]"), ["A\n  C"]);
});

test("acceptance: same-line declarations never leak into bare siblings", () => {
    assert.deepEqual(pageOf("List [Item[Icon] Item Item]"), [
        "List\n  (+)\n    Item\n      Icon\n    Item\n    Item",
    ]);
});

test("unit selection: single-subject line for a placed entity is declaration-only", () => {
    const result = compile("Header / Sidebar + Main / Footer\nMain [ Tabs / Content ]\nContent [Form / Preview]");
    assert.deepEqual(result.unitLineNumbers, [1]);
    // 三行拆分与单行等效
    assert.deepEqual(pageOf("Header / Sidebar + Main / Footer\nMain [ Tabs / Content ]\nContent [Form / Preview]"), [
        "(/)\n  Header\n  (+)\n    Sidebar\n    Main\n      (/)\n        Tabs\n        Content\n          (/)\n            Form\n            Preview\n  Footer",
    ]);
});

test("page composition: surviving units compose the single page root in document order", () => {
    const result = compile("A [ X ]\nB [ Y ]\nA / B");
    assert.deepEqual(result.unitLineNumbers, [1, 3]);
    assert.deepEqual(pageTrees(result), [
        "(/)\n  A\n    X\n  (/)\n    A\n      X\n    B\n      Y",
    ]);
});

test("page composition: disjoint units flow vertically, never split into sections", () => {
    const result = compile("Row [ Col[Titles] + Col[Body] ]\nList [Item Item Item]");
    assert.ok(result.page, "a document is exactly one page");
    assert.deepEqual(pageTrees(result), [
        "(/)\n  Row\n    (+)\n      Col\n        Titles\n      Col\n        Body\n  List\n    (+)\n      Item\n      Item\n      Item",
    ]);
});

test("multi-subject replacement drops entities that only existed in the replaced line", () => {
    const result = compile("Header / Main [ A ] / Footer\nHeader / Main [ B ]");
    assert.deepEqual(result.unitLineNumbers, [2]);
    assert.deepEqual(pageTrees(result), ["(/)\n  Header\n  Main\n    B"]);
});

test("terminus nodes keep entity-level styles", () => {
    const result = compile("A: bg red;\nA[B]\nB[A]");
    // 裸引用展开不包 group：A 的 content 直接是 B 实例，B 的 content 是终止 A
    const innerA = result.page.node.content.node.content.node;
    assert.equal(innerA.terminated, true);
    assert.equal(innerA.styles["background-color"], "red");
});

test("instance inline styles override entity-level styles per occurrence", () => {
    const result = compile("List [Item: bg #99f; Item Item]\nItem: bg #f99;");
    const row = result.page.node.content.children;
    assert.equal(row[0].node.styles["background-color"], "#99f");
    assert.equal(row[1].node.styles["background-color"], "#f99");
    assert.equal(row[2].node.styles["background-color"], "#f99");
});

test("style-only document exposes its templates as the page root", () => {
    const result = compile("A: bg red;");
    assert.ok(result.page);
    assert.equal(result.page.node.templateName, "A");
    assert.equal(result.page.node.styles["background-color"], "red");
});

test("empty source yields no page and no crash", () => {
    const result = compile("");
    assert.equal(result.page, null);
});

test("CRLF source compiles identically to LF", () => {
    const src = "Header / Sidebar + Main [ Tabs / Content ] / Footer\nContent [Form / Preview]";
    assert.deepEqual(pageOf(src.replace(/\n/g, "\r\n")), pageOf(src));
});

test("entity names colliding with Object.prototype are legal", () => {
    for (const name of ["constructor", "toString", "valueOf", "hasOwnProperty", "propertyIsEnumerable"]) {
        const result = compile(`A [ ${name} ]`);
        assert.equal(result.diagnostics.filter((d) => d.level === "error").length, 0, name);
        assert.ok(result.page, name);
    }

    const styled = compile("valueOf: bg red;");
    assert.equal(styled.diagnostics.filter((d) => d.level === "error").length, 0);
    assert.equal(styled.page.node.styles["background-color"], "red");
});

test("expansion budget truncates runaway documents with an error diagnostic", () => {
    let source = "Root [ X0 ]\n";
    for (let i = 0; i < 20; i += 1) {
        source += `X${i} [ X${i + 1} X${i + 1} ]\n`;
    }
    const result = compile(source);
    assert.ok(
        result.diagnostics.some((d) => d.level === "error" && /exceeded \d+ nodes/.test(d.message)),
        "expected an expansion-budget error"
    );
});

test("expansion depth is capped with a diagnostic instead of a stack overflow", () => {
    const lines = [];
    for (let i = 0; i < 5000; i += 1) {
        lines.push(`X${i} [ X${i + 1} ]`);
    }
    const result = compile(lines.join("\n"));
    assert.ok(
        result.diagnostics.some((d) => d.level === "error" && /depth 1000/.test(d.message)),
        "expected an expansion-depth error diagnostic"
    );
    assert.ok(result.page, "the page should still be produced with a truncated chain");
});
