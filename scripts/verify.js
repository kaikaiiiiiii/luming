#!/usr/bin/env node

/**
 * Local consistency checks that should pass before a release or a deploy.
 * Deliberately does not depend on GitHub Actions: run it with `npm run verify`.
 */

const { spawnSync } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const ROOT = path.resolve(__dirname, "..");
const NODE = process.execPath;
const TSC = path.join(ROOT, "node_modules", "typescript", "bin", "tsc");
const CLI = path.join(ROOT, "dist", "cli.js");

let failures = 0;

function normalize(text) {
    return text.replace(/\r\n/g, "\n");
}

function run(command, args, options = {}) {
    const result = spawnSync(command, args, {
        cwd: ROOT,
        encoding: "utf8",
        ...options,
    });
    if (result.error) {
        throw result.error;
    }
    if (result.status !== 0) {
        const output = `${result.stdout || ""}${result.stderr || ""}`.trim();
        throw new Error(
            `${path.basename(command)} ${args.join(" ")} exited ${result.status}` +
            (output ? `\n${output}` : "")
        );
    }
    return result;
}

function check(name, fn) {
    try {
        fn();
        console.log(`PASS ${name}`);
    } catch (error) {
        failures += 1;
        console.error(`FAIL ${name}`);
        console.error(`  ${String(error.message || error).split("\n").join("\n  ")}`);
    }
}

check("clean dist", () => {
    fs.rmSync(path.join(ROOT, "dist"), { recursive: true, force: true });
});

check("typecheck", () => {
    run(NODE, [TSC, "-p", "tsconfig.json", "--noEmit"]);
});

check("build", () => {
    run(NODE, [TSC, "-p", "tsconfig.json"]);
});

check("unit tests", () => {
    run(NODE, ["--test", "tests/"]);
});

check("semantics matrix count", () => {
    const source = fs.readFileSync(path.join(ROOT, "tests", "semantics-matrix.js"), "utf8");
    const expected = (source.match(/^case1\(/gm) || []).length;
    const result = run(NODE, ["tests/semantics-matrix.js"]);
    const match = /ALL (\d+) CASES PASS/.exec(result.stdout);
    if (!match) {
        throw new Error("semantics matrix did not print 'ALL <n> CASES PASS'");
    }
    if (Number(match[1]) !== expected) {
        throw new Error(`matrix printed ${match[1]} cases but the source defines ${expected}`);
    }
});

check("playground is reproducible", () => {
    const file = path.join(ROOT, "playground.html");
    const before = fs.readFileSync(file);
    try {
        run(NODE, [path.join(ROOT, "scripts", "build-playground.js")]);
        const after = fs.readFileSync(file);
        if (!before.equals(after)) {
            throw new Error("playground.html is stale; run `npm run playground` and commit the result");
        }
    } catch (error) {
        fs.writeFileSync(file, before);
        throw error;
    }
});

check("example previews are reproducible", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "luming-verify-examples-"));
    try {
        const examples = path.join(ROOT, "examples");
        for (const name of fs.readdirSync(examples)) {
            if (!name.endsWith(".luming")) {
                continue;
            }
            const base = name.slice(0, -".luming".length);
            const preview = path.join(examples, `${base}.preview.html`);
            if (!fs.existsSync(preview)) {
                throw new Error(`missing ${base}.preview.html for ${name}`);
            }
            const output = path.join(dir, `${base}.html`);
            run(NODE, [CLI, "g", "-i", path.join(examples, name), "--html", "-o", output]);
            const generated = normalize(fs.readFileSync(output, "utf8"));
            const committed = normalize(fs.readFileSync(preview, "utf8"));
            if (generated !== committed) {
                throw new Error(
                    `${base}.preview.html is stale; regenerate it with the documented command`
                );
            }
        }
    } finally {
        fs.rmSync(dir, { recursive: true, force: true });
    }
});

check("package entry (CLI only)", () => {
    const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8"));
    if (!pkg.bin || pkg.bin.lum !== "dist/cli.js") {
        throw new Error("package.json must expose bin.lum = dist/cli.js");
    }
    if (pkg.main || pkg.types) {
        throw new Error("CLI-only package must not declare main/types (no programmatic API)");
    }
    if (!fs.existsSync(path.join(ROOT, "dist", "cli.js"))) {
        throw new Error("dist/cli.js is missing; run the build first");
    }
    if (fs.existsSync(path.join(ROOT, "index.ts")) || fs.existsSync(path.join(ROOT, "index.d.ts"))) {
        throw new Error("root index.ts / index.d.ts must not exist (CLI-only package)");
    }
    if (/Vue|React/.test(pkg.description || "")) {
        throw new Error("package.json description still advertises Vue/React component generation");
    }
    if (fs.existsSync(path.join(ROOT, "src", "generator.ts"))) {
        throw new Error("src/generator.ts must not exist (Vue/React generation was removed)");
    }
});

check("docs have English translations", () => {
    const docs = path.join(ROOT, "docs");
    for (const name of fs.readdirSync(docs)) {
        if (!name.endsWith(".md") || name.endsWith(".en.md")) {
            continue;
        }
        const translation = `${name.slice(0, -".md".length)}.en.md`;
        if (!fs.existsSync(path.join(docs, translation))) {
            throw new Error(`missing English translation: docs/${translation}`);
        }
    }
});

if (failures === 0) {
    console.log("\nAll checks passed.");
} else {
    console.error(`\n${failures} check(s) failed.`);
    process.exitCode = 1;
}
