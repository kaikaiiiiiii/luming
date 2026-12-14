const { test } = require("node:test");
const assert = require("node:assert");
const { spawnSync } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const ROOT = path.join(__dirname, "..");
const PKG = JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8"));

function npmCliPath() {
    const candidates = [
        process.env.npm_execpath,
        path.join(path.dirname(process.execPath), "node_modules", "npm", "bin", "npm-cli.js"),
        path.join(process.env.APPDATA || "", "npm", "node_modules", "npm", "bin", "npm-cli.js"),
    ].filter(Boolean);
    return candidates.find((candidate) => fs.existsSync(candidate)) || null;
}

function runNpm(args, options = {}) {
    const npmCli = npmCliPath();
    const command = npmCli ? process.execPath : process.platform === "win32" ? "npm.cmd" : "npm";
    const commandArgs = npmCli ? [npmCli, ...args] : args;
    const result = spawnSync(command, commandArgs, {
        cwd: ROOT,
        encoding: "utf8",
        shell: !npmCli && process.platform === "win32",
        ...options,
    });
    if (result.error) {
        throw result.error;
    }
    if (result.status !== 0) {
        throw new Error(
            `npm ${args.join(" ")} exited ${result.status}\n${result.stdout || ""}${result.stderr || ""}`
        );
    }
    return result;
}

test("the packed CLI installs and produces the documented output", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "luming-package-"));
    try {
        runNpm(["pack", "--pack-destination", dir]);
        const tarball = fs.readdirSync(dir).find((name) => name.endsWith(".tgz"));
        assert.ok(tarball, "npm pack did not produce a tarball");

        const prefix = path.join(dir, "prefix");
        runNpm(["install", "--prefix", prefix, path.join(dir, tarball)]);
        const cli = path.join(prefix, "node_modules", "luming-say", "dist", "cli.js");
        assert.ok(fs.existsSync(cli), "installed package is missing dist/cli.js");

        const version = spawnSync(process.execPath, [cli, "--version"], { encoding: "utf8" });
        assert.equal(version.status, 0, version.stderr);
        assert.equal(version.stdout.trim(), `${PKG.name} ${PKG.version}`);

        const fragment = spawnSync(process.execPath, [cli, "g", "--pure"], {
            input: "A / B",
            encoding: "utf8",
        });
        assert.equal(fragment.status, 0, fragment.stderr);
        assert.equal(
            fragment.stdout,
            '<div class="luming-page"><div style="display: flex; flex-direction: column;"><div></div><div></div></div></div>\n'
        );

        const inputFile = path.join(dir, "page.luming");
        const outputFile = path.join(dir, "page.html");
        fs.writeFileSync(inputFile, "A: bg #fda; 70;", "utf8");
        const fromFile = spawnSync(
            process.execPath,
            [cli, "g", "-i", inputFile, "--pure", "-o", outputFile],
            { encoding: "utf8" }
        );
        assert.equal(fromFile.status, 0, fromFile.stderr);
        assert.equal(
            fs.readFileSync(outputFile, "utf8"),
            '<div class="luming-page"><div style="background-color: #fda; width: 70%;"></div></div>'
        );

        const project = path.join(dir, "project");
        fs.mkdirSync(path.join(project, ".git"), { recursive: true });
        const installSkill = spawnSync(process.execPath, [cli, "skill", "install"], {
            cwd: project,
            encoding: "utf8",
        });
        assert.equal(installSkill.status, 0, installSkill.stderr);
        const installedSkill = path.join(project, ".agents", "skills", "luming", "SKILL.md");
        assert.ok(fs.existsSync(installedSkill), "skill install did not create SKILL.md");
        assert.equal(
            fs.readFileSync(installedSkill, "utf8"),
            fs.readFileSync(path.join(ROOT, "skill", "SKILL.md"), "utf8")
        );
    } finally {
        fs.rmSync(dir, { recursive: true, force: true });
    }
});
