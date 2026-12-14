const { test } = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { parse } = require("../dist/src/parser.js");

const TEMPLATE = fs.readFileSync(
    path.join(__dirname, "..", "scripts", "playground-template.html"),
    "utf8"
);

/**
 * The highlighter in the playground is a second implementation of the style-area
 * scan. Extract it and assert its segment boundaries agree with the parser for
 * values containing `;` inside parentheses (e.g. data URLs).
 */
function extractStyleSegments() {
    const match = /function styleSegments\(source, start, end\) \{[\s\S]*?\n    \}/.exec(TEMPLATE);
    assert.ok(match, "styleSegments not found in the playground template");
    const fn = vm.runInNewContext(`${match[0]}\nstyleSegments;`, {});
    assert.equal(typeof fn, "function");
    return fn;
}

test("playground style segmentation keeps ; inside parentheses in one segment", () => {
    const styleSegments = extractStyleSegments();
    const source = "A: background url(data:image/png;base64,AAAA);";
    const start = source.indexOf(":") + 1;
    const segments = styleSegments(source, start, source.length);
    assert.equal(segments.length, 1, "a data URL must stay one style segment");
    assert.equal(
        segments[0].text.trim(),
        "background url(data:image/png;base64,AAAA)"
    );

    const doc = parse(source);
    assert.deepEqual(doc.templates.A.styles, {
        background: "url(data:image/png;base64,AAAA)",
    });
});

test("playground style segmentation still splits top-level ;", () => {
    const styleSegments = extractStyleSegments();
    const source = "A: bg red; 70;";
    const start = source.indexOf(":") + 1;
    const segments = styleSegments(source, start, source.length);
    assert.deepEqual(
        segments.map((segment) => segment.text.trim()),
        ["bg red", "70"]
    );
});
