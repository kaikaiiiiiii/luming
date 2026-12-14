#!/usr/bin/env node

import { spawn } from "node:child_process";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import {
    compile,
    Diagnostic,
    readCanonicalSkill,
    readInstalledSkill,
    removeSkill,
    renderPageHtml,
    resolveProjectRoot,
    skillFilePath,
    writeSkill,
} from "./src";

const DEFAULT_TOOL_ROOT = ".agents";

function printHelp(): void {
    process.stdout.write(`Luming CLI — compile .luming page-structure files.

Usage:
  lum preview <input.luming>
  lum g -i <input.luming> [-o <output.html>] [--pure] [--html]
  lum generate ...            same as "g"
  lum skill install [--path <tool-root>] [--force]
  lum skill remove [--path <tool-root>] [--all]
  lum --version
  lum --help

Input/output:
  g reads stdin when -i is absent and writes stdout when -o is absent,
  so "lum g" works as a pipe filter.

Modes:
  default   visual mode: adds Luming's default look (borders, spacing, labels)
  --pure    pure mode: only the styles you wrote plus layout-essential flex CSS
  --html    wrap the fragment in a complete HTML document

Skill:
  install writes <project>/.agents/skills/luming/SKILL.md by default.
  --path .dsh writes <project>/.dsh/skills/luming/SKILL.md instead.
  remove deletes the default copy; --all scans every first-level directory
  for */skills/luming/SKILL.md and removes each match.
`);
}

function readVersion(): string {
    const manifest = path.join(__dirname, "..", "package.json");
    try {
        const pkg = JSON.parse(fs.readFileSync(manifest, "utf8")) as {
            name?: string;
            version?: string;
        };
        return `${pkg.name ?? "luming-say"} ${pkg.version ?? "0.0.0"}`;
    } catch {
        return "luming-say";
    }
}

function nextValue(args: string[], index: number, flag: string): string {
    const value = args[index + 1];
    if (!value || value.startsWith("-")) {
        throw new Error(`Missing value for ${flag}`);
    }
    return value;
}

function readInput(inputPath?: string): string {
    if (inputPath) {
        const absolute = path.resolve(process.cwd(), inputPath);
        if (!fs.existsSync(absolute)) {
            throw new Error(`Input file not found: ${absolute}`);
        }
        return fs.readFileSync(absolute, "utf8");
    }
    if (process.stdin.isTTY) {
        throw new Error("No input: pass -i <file> or pipe a Luming document on stdin.");
    }
    return fs.readFileSync(0, "utf8");
}

/**
 * Print diagnostics to stderr and report whether any of them is an error.
 * Warnings alone keep the exit code at 0; errors set it to 1.
 */
function reportDiagnostics(diagnostics: Diagnostic[]): boolean {
    for (const diagnostic of diagnostics) {
        const location = diagnostic.line !== undefined ? `line ${diagnostic.line}: ` : "";
        process.stderr.write(
            `${location}[${diagnostic.level}] ${sanitizeDiagnosticText(diagnostic.message)}\n`
        );
    }
    return diagnostics.some((diagnostic) => diagnostic.level === "error");
}

/**
 * Diagnostics can echo raw author input. Escape control characters so a
 * document cannot drive terminal escape sequences (OSC 52 clipboard writes,
 * title changes, ...) through stderr.
 */
function sanitizeDiagnosticText(text: string): string {
    return text.replace(
        /[\u0000-\u001f\u007f]/g,
        (char) => `\\u${char.charCodeAt(0).toString(16).padStart(4, "0")}`
    );
}

interface GenerateOptions {
    input?: string;
    output?: string;
    pure: boolean;
    fullDocument: boolean;
    help: boolean;
}

function parseGenerateArgs(args: string[]): GenerateOptions {
    const options: GenerateOptions = {
        pure: false,
        fullDocument: false,
        help: false,
    };
    for (let i = 0; i < args.length; i += 1) {
        const arg = args[i];
        if (arg === "-h" || arg === "--help") {
            options.help = true;
            continue;
        }
        if (arg === "-i" || arg === "--input") {
            options.input = nextValue(args, i, arg);
            i += 1;
            continue;
        }
        if (arg === "-o" || arg === "--output") {
            options.output = nextValue(args, i, arg);
            i += 1;
            continue;
        }
        if (arg === "--pure") {
            options.pure = true;
            continue;
        }
        if (arg === "--html") {
            options.fullDocument = true;
            continue;
        }
        throw new Error(`Unknown option: ${arg}`);
    }
    return options;
}

function runGenerate(args: string[]): void {
    const options = parseGenerateArgs(args);
    if (options.help) {
        printHelp();
        return;
    }

    const source = readInput(options.input);
    const result = compile(source, { mode: "preview" });
    const html = renderPageHtml(result, {
        pure: options.pure,
        fullDocument: options.fullDocument,
    });

    if (options.output) {
        const outputPath = path.resolve(process.cwd(), options.output);
        if (options.input) {
            const inputPath = path.resolve(process.cwd(), options.input);
            const samePath = process.platform === "win32"
                ? inputPath.toLowerCase() === outputPath.toLowerCase()
                : inputPath === outputPath;
            const sameFile = fs.existsSync(outputPath) && isSameFile(inputPath, outputPath);
            if (samePath || sameFile) {
                throw new Error(`Output path must differ from input path: ${outputPath}`);
            }
        }
        fs.writeFileSync(outputPath, html, "utf8");
        process.stdout.write(`Written: ${outputPath}\n`);
    } else {
        process.stdout.write(html.endsWith("\n") ? html : `${html}\n`);
    }

    if (reportDiagnostics(result.diagnostics)) {
        process.exitCode = 1;
    }
}

/**
 * True when two existing paths refer to the same file, including hard links and
 * symbolic links (`realpath` alone cannot detect hard links).
 */
function isSameFile(left: string, right: string): boolean {
    try {
        const a = fs.statSync(left);
        const b = fs.statSync(right);
        return a.dev === b.dev && a.ino === b.ino;
    } catch {
        return false;
    }
}

interface PreviewOptions {
    input?: string;
    help: boolean;
}

function parsePreviewArgs(args: string[]): PreviewOptions {
    const options: PreviewOptions = { help: false };
    for (const arg of args) {
        if (arg === "-h" || arg === "--help") {
            options.help = true;
            continue;
        }
        if (arg.startsWith("-")) {
            throw new Error(`Unknown option: ${arg}`);
        }
        if (options.input) {
            throw new Error(`Unexpected argument: ${arg}`);
        }
        options.input = arg;
    }
    return options;
}

function openInBrowser(filePath: string): void {
    // Test hook: preview tests must not launch a real browser.
    if (process.env.LUMING_NO_OPEN === "1") {
        return;
    }
    const [command, args]: [string, string[]] =
        process.platform === "win32"
            ? ["cmd", ["/c", "start", "", filePath]]
            : process.platform === "darwin"
                ? ["open", [filePath]]
                : ["xdg-open", [filePath]];
    try {
        const child = spawn(command, args, { detached: true, stdio: "ignore" });
        child.on("error", () => {
            process.stderr.write(`Warning: could not open a browser; open ${filePath} manually.\n`);
        });
        child.unref();
    } catch {
        process.stderr.write(`Warning: could not open a browser; open ${filePath} manually.\n`);
    }
}

function runPreview(args: string[]): void {
    const options = parsePreviewArgs(args);
    if (options.help) {
        printHelp();
        return;
    }

    const source = readInput(options.input);
    const result = compile(source, { mode: "preview" });
    const html = renderPageHtml(result, {
        pure: false,
        fullDocument: true,
        includeDiagnostics: true,
        title: "Luming Preview",
    });

    // Private, unpredictable directory: the preview document embeds the source
    // HTML, so a predictable name in a shared temp directory is avoidable.
    const previewDir = fs.mkdtempSync(path.join(os.tmpdir(), "luming-preview-"));
    const outputPath = path.join(previewDir, "preview.html");
    fs.writeFileSync(outputPath, html, { encoding: "utf8", mode: 0o600 });
    openInBrowser(outputPath);
    process.stdout.write(`Preview opened: ${outputPath}\n`);

    if (reportDiagnostics(result.diagnostics)) {
        process.exitCode = 1;
    }
}

interface SkillInstallOptions {
    toolRoot?: string;
    force: boolean;
}

interface SkillRemoveOptions {
    toolRoot?: string;
    all: boolean;
}

function runSkillInstall(args: string[]): void {
    const options: SkillInstallOptions = { force: false };
    for (let i = 0; i < args.length; i += 1) {
        const arg = args[i];
        if (arg === "-h" || arg === "--help") {
            printHelp();
            return;
        }
        if (arg === "--path") {
            options.toolRoot = nextValue(args, i, arg);
            i += 1;
            continue;
        }
        if (arg === "-f" || arg === "--force") {
            options.force = true;
            continue;
        }
        throw new Error(`Unknown option for skill install: ${arg}`);
    }

    const projectRoot = resolveProjectRoot(process.cwd());
    const toolRoot = options.toolRoot
        ? path.resolve(projectRoot, options.toolRoot)
        : path.join(projectRoot, DEFAULT_TOOL_ROOT);
    warnOutsideProjectRoot(projectRoot, toolRoot);
    const target = skillFilePath(toolRoot);
    const content = readCanonicalSkill();
    const existing = readInstalledSkill(toolRoot);

    if (existing === content) {
        process.stdout.write(`Up to date: ${target}\n`);
        return;
    }
    if (existing !== null && !options.force) {
        throw new Error(
            `Skill already exists with different content: ${target}. ` +
            `Re-run with --force to overwrite.`
        );
    }

    writeSkill(toolRoot, content);
    process.stdout.write(
        existing === null ? `Installed: ${target}\n` : `Updated: ${target} (--force)\n`
    );
}

function runSkillRemove(args: string[]): void {
    const options: SkillRemoveOptions = { all: false };
    for (let i = 0; i < args.length; i += 1) {
        const arg = args[i];
        if (arg === "-h" || arg === "--help") {
            printHelp();
            return;
        }
        if (arg === "--path") {
            options.toolRoot = nextValue(args, i, arg);
            i += 1;
            continue;
        }
        if (arg === "--all") {
            options.all = true;
            continue;
        }
        throw new Error(`Unknown option for skill remove: ${arg}`);
    }

    const projectRoot = resolveProjectRoot(process.cwd());

    if (options.all) {
        if (options.toolRoot) {
            throw new Error("--all scans every first-level directory; it cannot be combined with --path.");
        }
        const directories = fs
            .readdirSync(projectRoot, { withFileTypes: true })
            .filter((entry) => entry.isDirectory())
            .map((entry) => path.join(projectRoot, entry.name));
        let removed = 0;
        for (const directory of directories) {
            if (removeSkill(directory)) {
                process.stdout.write(`Removed: ${skillFilePath(directory)}\n`);
                removed += 1;
            }
        }
        if (removed === 0) {
            process.stdout.write("No luming skill found in first-level directories.\n");
        }
        return;
    }

    const toolRoot = options.toolRoot
        ? path.resolve(projectRoot, options.toolRoot)
        : path.join(projectRoot, DEFAULT_TOOL_ROOT);
    warnOutsideProjectRoot(projectRoot, toolRoot);
    const target = skillFilePath(toolRoot);
    if (removeSkill(toolRoot)) {
        process.stdout.write(`Removed: ${target}\n`);
    } else {
        process.stdout.write(`Not installed: ${target}\n`);
    }
}

function isWithinProjectRoot(projectRoot: string, target: string): boolean {
    const relative = path.relative(projectRoot, target);
    return relative === "" || (!relative.startsWith("..") && !path.isAbsolute(relative));
}

/** `--path` is allowed to point anywhere, but escaping the project root is worth a warning. */
function warnOutsideProjectRoot(projectRoot: string, toolRoot: string): void {
    if (!isWithinProjectRoot(projectRoot, toolRoot)) {
        process.stderr.write(`Warning: --path resolves outside the project root: ${toolRoot}\n`);
    }
}

function runSkill(args: string[]): void {
    const action = args[0];
    if (!action || action === "-h" || action === "--help") {
        printHelp();
        return;
    }
    if (action === "install") {
        runSkillInstall(args.slice(1));
        return;
    }
    if (action === "remove") {
        runSkillRemove(args.slice(1));
        return;
    }
    throw new Error(`Unknown skill command: ${action}. Use "install" or "remove".`);
}

function main(): void {
    const [command, ...rest] = process.argv.slice(2);
    try {
        if (!command || command === "-h" || command === "--help" || command === "help") {
            printHelp();
            return;
        }
        if (command === "-V" || command === "--version" || command === "version") {
            process.stdout.write(`${readVersion()}\n`);
            return;
        }
        if (command === "preview") {
            runPreview(rest);
            return;
        }
        if (command === "g" || command === "generate") {
            runGenerate(rest);
            return;
        }
        if (command === "skill") {
            runSkill(rest);
            return;
        }
        throw new Error(`Unknown command: ${command}`);
    } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        process.stderr.write(`Error: ${message}\n`);
        process.exitCode = 1;
    }
}

main();
