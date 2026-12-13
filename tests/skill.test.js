const { test } = require("node:test");
const assert = require("node:assert");
const { spawnSync } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { compile } = require("../dist/src/compile.js");

const ROOT = path.join(__dirname, "..");
const CLI = path.join(ROOT, "dist", "cli.js");
const SKILL_SOURCE = path.join(ROOT, "skill", "SKILL.md");
const SKILL_CONTENT = fs.readFileSync(SKILL_SOURCE, "utf8");

function tmpdir(prefix) {
    return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

/** Throwaway project with a `.git` marker so project-root detection is stable. */
function makeProject() {
    const dir = tmpdir("luming-skill-project-");
    fs.mkdirSync(path.join(dir, ".git"));
    return dir;
}

function run(args, cwd) {
    return spawnSync(process.execPath, [CLI, ...args], {
        cwd: cwd || ROOT,
        encoding: "utf8",
    });
}

function skillFile(project, toolRoot) {
    return path.join(project, toolRoot, "skills", "luming", "SKILL.md");
}

test("canonical skill file has valid frontmatter and cheat sheet", () => {
    assert.ok(fs.existsSync(SKILL_SOURCE), "skill/SKILL.md is missing");
    assert.match(SKILL_CONTENT, /^---\nname: luming\ndescription: /);
    assert.ok(SKILL_CONTENT.includes("## Cheat sheet"));
});

test("every luming code block in the canonical skill compiles without errors", () => {
    const blocks = [...SKILL_CONTENT.matchAll(/```luming\n([\s\S]*?)```/g)].map((match) => match[1]);
    assert.ok(blocks.length > 0, "expected at least one luming example");
    for (const block of blocks) {
        const result = compile(block);
        const errors = result.diagnostics.filter((diagnostic) => diagnostic.level === "error");
        assert.deepEqual(errors, [], `invalid luming example:\n${block}`);
    }
});

test("skill install defaults to .agents/skills/luming/SKILL.md", () => {
    const project = makeProject();
    const result = run(["skill", "install"], project);
    assert.equal(result.status, 0, result.stderr);
    const target = skillFile(project, ".agents");
    assert.ok(fs.existsSync(target), "installed skill file missing");
    assert.equal(fs.readFileSync(target, "utf8"), SKILL_CONTENT);
    assert.ok(result.stdout.includes(target));
});

test("skill install warns when --path resolves outside the project root", () => {
    const project = makeProject();
    const outside = fs.mkdtempSync(path.join(os.tmpdir(), "luming-outside-"));
    try {
        const result = run(["skill", "install", "--path", outside], project);
        assert.equal(result.status, 0, result.stderr);
        assert.match(result.stderr, /outside the project root/);
        assert.ok(fs.existsSync(path.join(outside, "skills", "luming", "SKILL.md")));
    } finally {
        fs.rmSync(outside, { recursive: true, force: true });
    }
});

test("skill install --path .dsh targets .dsh/skills/luming/SKILL.md", () => {
    const project = makeProject();
    const result = run(["skill", "install", "--path", ".dsh"], project);
    assert.equal(result.status, 0, result.stderr);
    assert.ok(fs.existsSync(skillFile(project, ".dsh")));
    assert.ok(!fs.existsSync(skillFile(project, ".agents")));
});

test("skill install is idempotent when the copy is unchanged", () => {
    const project = makeProject();
    run(["skill", "install"], project);
    const second = run(["skill", "install"], project);
    assert.equal(second.status, 0, second.stderr);
    assert.ok(second.stdout.includes("Up to date"));
});

test("skill install refuses a different copy without --force", () => {
    const project = makeProject();
    const target = skillFile(project, ".agents");
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, "stale skill\n", "utf8");

    const refused = run(["skill", "install"], project);
    assert.equal(refused.status, 1);
    assert.match(refused.stderr, /--force/);
    assert.equal(fs.readFileSync(target, "utf8"), "stale skill\n");

    const forced = run(["skill", "install", "--force"], project);
    assert.equal(forced.status, 0, forced.stderr);
    assert.equal(fs.readFileSync(target, "utf8"), SKILL_CONTENT);
    assert.ok(forced.stdout.includes("--force"));
});

test("skill remove deletes the default .agents copy and prunes empty dirs", () => {
    const project = makeProject();
    run(["skill", "install"], project);
    const target = skillFile(project, ".agents");

    const result = run(["skill", "remove"], project);
    assert.equal(result.status, 0, result.stderr);
    assert.ok(!fs.existsSync(target));
    assert.ok(!fs.existsSync(path.join(project, ".agents", "skills", "luming")));
    assert.ok(result.stdout.includes("Removed"));
});

test("skill remove reports a missing copy without failing", () => {
    const project = makeProject();
    const result = run(["skill", "remove"], project);
    assert.equal(result.status, 0, result.stderr);
    assert.ok(result.stdout.includes("Not installed"));
});

test("skill remove --path targets only that tool root", () => {
    const project = makeProject();
    run(["skill", "install", "--path", ".dsh"], project);
    run(["skill", "install"], project);

    const result = run(["skill", "remove", "--path", ".dsh"], project);
    assert.equal(result.status, 0, result.stderr);
    assert.ok(!fs.existsSync(skillFile(project, ".dsh")));
    assert.ok(fs.existsSync(skillFile(project, ".agents")));
});

test("skill remove --all removes every first-level */skills/luming copy", () => {
    const project = makeProject();
    run(["skill", "install", "--path", ".dsh"], project);
    run(["skill", "install", "--path", ".claude"], project);
    run(["skill", "install"], project);

    const result = run(["skill", "remove", "--all"], project);
    assert.equal(result.status, 0, result.stderr);
    assert.ok(!fs.existsSync(skillFile(project, ".dsh")));
    assert.ok(!fs.existsSync(skillFile(project, ".claude")));
    assert.ok(!fs.existsSync(skillFile(project, ".agents")));
    assert.equal(result.stdout.match(/Removed:/g).length, 3);
});

test("skill remove --all keeps unrelated directories", () => {
    const project = makeProject();
    const unrelated = path.join(project, "src");
    fs.mkdirSync(unrelated, { recursive: true });
    fs.writeFileSync(path.join(unrelated, "index.ts"), "export {};\n", "utf8");

    const result = run(["skill", "remove", "--all"], project);
    assert.equal(result.status, 0, result.stderr);
    assert.ok(fs.existsSync(path.join(unrelated, "index.ts")));
    assert.ok(result.stdout.includes("No luming skill found"));
});

test("skill remove rejects --all combined with --path", () => {
    const project = makeProject();
    const result = run(["skill", "remove", "--all", "--path", ".dsh"], project);
    assert.equal(result.status, 1);
    assert.match(result.stderr, /cannot be combined/);
});

test("skill install rejects unknown options", () => {
    const project = makeProject();
    const result = run(["skill", "install", "--scope", "user"], project);
    assert.equal(result.status, 1);
    assert.match(result.stderr, /Unknown option for skill install: --scope/);
});

test("skill rejects unknown actions", () => {
    const project = makeProject();
    const result = run(["skill", "list"], project);
    assert.equal(result.status, 1);
    assert.match(result.stderr, /Unknown skill command: list/);
});
