const { test } = require("node:test");
const assert = require("node:assert");
const { compile } = require("../dist/src/compile.js");
const { renderPageHtml, renderPreviewHtml } = require("../dist/src/renderer.js");

const QUICKSTART =
    "Header / Sidebar + Main [ Tabs / Content ] / Footer\nContent [Form / Preview]\n\nMain: bg #fda; 70;\nTabs: label;\nForm: rd 4;";

function render(source, options = {}) {
    return renderPageHtml(compile(source, { mode: "preview" }), {
        fullDocument: true,
        includeDiagnostics: true,
        ...options,
    });
}

test("renders every entity label on a single page root", () => {
    const html = render(QUICKSTART);
    for (const name of ["Header", "Sidebar", "Main", "Tabs", "Content", "Form", "Preview", "Footer"]) {
        assert.ok(html.includes('class="luming-label">' + name + "<"), "missing label: " + name);
    }
    assert.equal(html.split('class="luming-page"').length - 1, 1, "one page root");
    assert.ok(!html.includes("luming-scene"), "a document is one page, never split into scenes");
});

test("keeps explicit width and equal-divides the remaining row child", () => {
    const html = render(QUICKSTART);
    assert.ok(html.includes("width: 70%;"), "Main should keep width: 70%");
    assert.equal(html.split("flex: 1 1 0").length - 1, 1, "only Sidebar should flex");
});

test("Fluent 2 defaults: medium corner, elevation shadow, brand level color", () => {
    const html = render(QUICKSTART);
    assert.ok(html.includes("border-radius: 8px;"), "Fluent medium corner radius");
    assert.ok(html.includes("box-shadow: 0 1px 2px rgba(0, 0, 0, 0.14), 0 0 2px rgba(0, 0, 0, 0.12);"),
        "Fluent elevation-4 shadow");
    assert.ok(html.includes("border: 1px solid #0F6CBD;"), "level 0 uses the Fluent brand color");
    assert.ok(html.includes('"Segoe UI"'), "page uses Segoe UI");
    assert.ok(html.includes("background: #fafafa;"), "Fluent neutral page background");
    assert.ok(html.includes("color: #616161;"), "labels use Fluent secondary text color");
});

test("user styles override the Fluent defaults (preset card provides its own shadow)", () => {
    const html = render("Panel: card;");
    assert.ok(html.includes("box-shadow: 0 1px 3px rgba(0, 0, 0, 0.1);"),
        "card preset shadow wins over the default");
    assert.ok(!html.includes("0 1px 2px rgba(0, 0, 0, 0.14)"),
        "default shadow must not leak onto the styled entity");
});

test("marks terminus nodes", () => {
    const html = render("A[B]\nB[A]");
    assert.ok(html.includes("(Terminus)"));
});

test("equal-divides all items of an implicit row", () => {
    const html = render("List [Item Item Item]");
    assert.equal(html.split("flex: 1 1 0").length - 1, 3);
});

test("renders preset classes as concrete CSS", () => {
    const html = render("Tabs: tab;\nForm: label;");
    assert.ok(html.includes("border-radius: 9999px;"));
    assert.ok(html.includes("padding: 4px 12px;"));
    assert.ok(html.includes("font-size: 12px;"));
});

test("embeds diagnostics", () => {
    const html = render("A: foo;");
    assert.ok(html.includes('class="luming-diags"'));
    assert.ok(html.includes("Unsupported style token: foo"));
    assert.ok(html.includes("[warning]"));
});

test("embeds error diagnostics", () => {
    const html = render("A | B");
    assert.ok(html.includes("luming-diags"));
    assert.ok(html.includes("Invalid character")); // 渲染器会把单引号转义为 &#39;
    assert.ok(html.includes("[error]"));
});

test("empty document renders with no crash", () => {
    const html = render("");
    assert.ok(html.includes('<div class="luming-page"></div>'));
});

test("pure mode emits only author styles and layout flex", () => {
    const html = render("Header / Main\nMain: bg #fda; 70;", { pure: true });
    assert.ok(html.includes("background-color: #fda"));
    assert.ok(html.includes("width: 70%"));
    assert.ok(html.includes("display: flex"));
    assert.ok(!html.includes("luming-label"));
    assert.ok(!html.includes("border: 1px solid"));
    assert.ok(!html.includes("box-shadow"));
    assert.ok(!html.includes("<style>"), "pure full document must not emit a style block");
});

test("style values are escaped: quotes cannot break the style attribute", () => {
    const visual = render('A: bg red" onmouseover="alert(1);');
    assert.ok(visual.includes("&quot;"));
    assert.ok(!/onmouseover="alert/.test(visual));

    const pure = render('A: bg red" onmouseover="alert(1);', { pure: true });
    assert.ok(pure.includes("&quot;"));
    assert.ok(!/onmouseover="alert/.test(pure));
});

test("style values cannot inject elements through url(...)", () => {
    const html = render('A: background url(https://e.com/a"><img src=x>");');
    assert.ok(!html.includes("<img"));
    assert.ok(html.includes("&quot;"));
});

test("legal CSS quotes stay intact through entity decoding", () => {
    const html = render('A: font-family "Segoe UI";');
    assert.ok(html.includes("&quot;Segoe UI&quot;"));
});

test("renderPreviewHtml delegates to the single page renderer", () => {
    const html = renderPreviewHtml(compile(QUICKSTART, { mode: "preview" }));
    assert.ok(html.includes('<div class="luming-page">'));
    assert.ok(!html.includes("luming-scene"));
});

test("control characters in style values are stripped from output", () => {
    const source = "A: bg x\u001bPq#0#1\u001b\\\u009b;";
    for (const options of [{}, { pure: true }, { fullDocument: true }]) {
        const html = renderPageHtml(compile(source), options);
        assert.ok(!html.includes("\u001b"), JSON.stringify(options));
        assert.ok(!/[\u007f-\u009f]/.test(html), JSON.stringify(options));
    }
});
