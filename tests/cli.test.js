const { test } = require("node:test");
const assert = require("node:assert");
const { spawnSync } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const ROOT = path.join(__dirname, "..");
const CLI = path.join(ROOT, "dist", "cli.js");
const INPUT =
    "Header / Sidebar + Main [ Tabs / Content ] / Footer\n" +
    "Content [Form / Preview]\n\n" +
    "Main: bg #fda; 70;\nTabs: label;\nForm: rd 4;";

function tmpdir(prefix) {
    return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function run(args, options = {}) {
    return spawnSync(process.execPath, [CLI, ...args], {
        cwd: options.cwd || ROOT,
        encoding: "utf8",
        input: options.input,
        env: { ...process.env, LUMING_NO_OPEN: "1", ...(options.env || {}) },
    });
}

test("g reads stdin and writes an html fragment to stdout", () => {
    const result = run(["g"], { input: INPUT });
    assert.equal(result.status, 0, result.stderr);
    assert.ok(result.stdout.includes('<div class="luming-page">'));
    assert.ok(result.stdout.includes("Header"));
    assert.ok(!result.stdout.includes("<!doctype html>"));
});

test("g -i reads a file and -o writes the html to that file", () => {
    const dir = tmpdir("luming-g-io-");
    const input = path.join(dir, "input.luming");
    const output = path.join(dir, "out.html");
    fs.writeFileSync(input, INPUT, "utf8");

    const result = run(["g", "-i", input, "-o", output]);
    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.stdout.trim(), `Written: ${output}`);
    assert.ok(fs.existsSync(output));
    assert.ok(fs.readFileSync(output, "utf8").includes('<div class="luming-page">'));
});

test("g --html wraps the fragment in a complete document", () => {
    const result = run(["g", "--html"], { input: INPUT });
    assert.equal(result.status, 0, result.stderr);
    assert.ok(result.stdout.startsWith("<!doctype html>"));
    assert.ok(result.stdout.includes("<html"));
    assert.ok(result.stdout.includes('<div class="luming-page">'));
});

test("g --pure keeps declared styles and layout flex, drops visual defaults", () => {
    const pureInput = "Header / Main [ Tabs / Content ]\nMain: bg #fda; 70;";
    const result = run(["g", "--pure"], { input: pureInput });
    assert.equal(result.status, 0, result.stderr);
    assert.ok(result.stdout.includes("background-color: #fda"));
    assert.ok(result.stdout.includes("width: 70%"));
    assert.ok(result.stdout.includes("display: flex"));
    assert.ok(!result.stdout.includes("luming-label"));
    assert.ok(!result.stdout.includes("border: 1px solid"));
    assert.ok(!result.stdout.includes("box-shadow"));
});

test("g reports diagnostics on stderr and exits 1", () => {
    const result = run(["g"], { input: "A [ B" });
    assert.equal(result.status, 1);
    assert.ok(result.stderr.includes("[error]"));
    assert.ok(result.stdout.includes('<div class="luming-page">'));
});

test("g rejects unknown options", () => {
    const result = run(["g", "--framework", "vue"], { input: INPUT });
    assert.equal(result.status, 1);
    assert.match(result.stderr, /Unknown option: --framework/);
});

test("preview writes a document and prints its path", () => {
    const dir = tmpdir("luming-preview-");
    const input = path.join(dir, "input.luming");
    fs.writeFileSync(input, INPUT, "utf8");

    const result = run(["preview", input]);
    assert.equal(result.status, 0, result.stderr);
    const match = /Preview opened: (.+\.html)/.exec(result.stdout);
    assert.ok(match, result.stdout);
    const output = match[1].trim();
    assert.ok(fs.existsSync(output));
    assert.ok(
        path.basename(path.dirname(output)).startsWith("luming-preview-"),
        "preview must live in a private unpredictable directory"
    );
    const html = fs.readFileSync(output, "utf8");
    assert.ok(html.startsWith("<!doctype html>"));
    assert.ok(html.includes('<div class="luming-page">'));
    fs.rmSync(path.dirname(output), { recursive: true, force: true });
});

test("preview accepts piped stdin", () => {
    const result = run(["preview"], { input: "A / B" });
    assert.equal(result.status, 0, result.stderr);
    const match = /Preview opened: (.+\.html)/.exec(result.stdout);
    assert.ok(match, result.stdout);
    fs.rmSync(path.dirname(match[1].trim()), { recursive: true, force: true });
});

test("preview rejects options", () => {
    const result = run(["preview", "input.luming", "--pure"]);
    assert.equal(result.status, 1);
    assert.match(result.stderr, /Unknown option: --pure/);
});

test("--version prints the package version", () => {
    const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8"));
    const result = run(["--version"]);
    assert.equal(result.status, 0);
    assert.equal(result.stdout.trim(), `${pkg.name} ${pkg.version}`);
});

test("help lists the new command set", () => {
    const result = run([]);
    assert.equal(result.status, 0);
    assert.ok(result.stdout.includes("lum g"));
    assert.ok(result.stdout.includes("lum skill install"));
    assert.ok(result.stdout.includes("lum skill remove"));
});

test("unknown commands fail", () => {
    const result = run(["frobnicate"]);
    assert.equal(result.status, 1);
    assert.match(result.stderr, /Unknown command: frobnicate/);
});

test("g refuses to overwrite its input file via -o", () => {
    const dir = tmpdir("luming-same-path-");
    const input = path.join(dir, "page.luming");
    fs.writeFileSync(input, INPUT, "utf8");

    const result = run(["g", "-i", input, "-o", input]);
    assert.equal(result.status, 1);
    assert.match(result.stderr, /Output path must differ from input path/);
    assert.equal(fs.readFileSync(input, "utf8"), INPUT);
});

test("g --pure --html emits no empty style block", () => {
    const result = run(["g", "--pure", "--html"], { input: "A / B" });
    assert.equal(result.status, 0, result.stderr);
    assert.ok(result.stdout.startsWith("<!doctype html>"));
    assert.ok(!result.stdout.includes("<style>"));
});

test("diagnostics escape terminal control characters", () => {
    const result = run(["g"], { input: "A: foo\u001b\u0007bar;" });
    assert.equal(result.status, 0, result.stderr);
    assert.ok(result.stderr.includes("\\u001b"));
    assert.ok(result.stderr.includes("\\u0007"));
    assert.ok(!result.stderr.includes("\u001b"));
});

test("g refuses to overwrite its input through a hard link", (t) => {
    const dir = tmpdir("luming-hardlink-");
    const input = path.join(dir, "page.luming");
    const link = path.join(dir, "page.html");
    try {
        fs.writeFileSync(input, INPUT, "utf8");
        try {
            fs.linkSync(input, link);
        } catch {
            t.skip("hard links are not supported on this filesystem");
            return;
        }
        const result = run(["g", "-i", input, "-o", link]);
        assert.equal(result.status, 1);
        assert.match(result.stderr, /Output path must differ from input path/);
        assert.equal(fs.readFileSync(input, "utf8"), INPUT);
    } finally {
        fs.rmSync(dir, { recursive: true, force: true });
    }
});

test("g --pure emits the exact documented fragment", () => {
    const result = run(["g", "--pure"], { input: "A / B" });
    assert.equal(result.status, 0, result.stderr);
    assert.equal(
        result.stdout,
        '<div class="luming-page"><div style="display: flex; flex-direction: column;"><div></div><div></div></div></div>\n'
    );
});

test("g --pure emits exactly the styles the author wrote", () => {
    const result = run(["g", "--pure"], { input: "A: bg #fda; 70;" });
    assert.equal(result.status, 0, result.stderr);
    assert.equal(
        result.stdout,
        '<div class="luming-page"><div style="background-color: #fda; width: 70%;"></div></div>\n'
    );
});

test("g strips control characters from style values on stdout", () => {
    const result = run(["g"], { input: "A: bg x\u001bPq#0#1\u001b\\;" });
    assert.equal(result.status, 0, result.stderr);
    assert.ok(!result.stdout.includes("\u001b"), "raw ESC must not reach stdout");
});
