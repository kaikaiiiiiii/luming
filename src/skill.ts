import * as fs from "node:fs";
import * as path from "node:path";

export const SKILL_NAME = "luming";
export const SKILL_FILE_NAME = "SKILL.md";

/** Nearest ancestor containing `.git`; falls back to the starting directory. */
export function resolveProjectRoot(startDir: string): string {
    const start = path.resolve(startDir);
    let current = start;
    for (;;) {
        if (fs.existsSync(path.join(current, ".git"))) {
            return current;
        }
        const parent = path.dirname(current);
        if (parent === current) {
            return start;
        }
        current = parent;
    }
}

/**
 * Skill bundle path for a tool root: `<toolRoot>/skills/luming/SKILL.md`.
 * `--path .dsh` therefore targets `.dsh/skills/luming/SKILL.md`, and the
 * default tool root `.agents` targets `.agents/skills/luming/SKILL.md`.
 */
export function skillFilePath(toolRoot: string): string {
    return path.join(toolRoot, "skills", SKILL_NAME, SKILL_FILE_NAME);
}

/** Read an installed skill body, or null when it does not exist yet. */
export function readInstalledSkill(toolRoot: string): string | null {
    const filePath = skillFilePath(toolRoot);
    return fs.existsSync(filePath) ? fs.readFileSync(filePath, "utf8") : null;
}

/** Write the skill bundle, creating the tool root and `skills/luming/` as needed. */
export function writeSkill(toolRoot: string, content: string): void {
    const filePath = skillFilePath(toolRoot);
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(filePath, content, "utf8");
}

/**
 * Delete `<toolRoot>/skills/luming/SKILL.md`, then remove the now-empty
 * `luming/` and `skills/` directories. Directories that still hold other
 * files are kept. Returns whether a skill file was actually removed.
 */
export function removeSkill(toolRoot: string): boolean {
    const filePath = skillFilePath(toolRoot);
    if (!fs.existsSync(filePath)) {
        return false;
    }
    fs.unlinkSync(filePath);
    const skillDir = path.dirname(filePath);
    const skillsDir = path.dirname(skillDir);
    for (const dir of [skillDir, skillsDir]) {
        try {
            if (fs.readdirSync(dir).length === 0) {
                fs.rmdirSync(dir);
            }
        } catch {
            // Directory already gone or unreadable; nothing left to prune.
        }
    }
    return true;
}

/**
 * Canonical skill copy shipped with this package (`skill/SKILL.md`, listed in
 * package.json "files"). Works both from dist/ during development and from an
 * installed package.
 */
export function resolveCanonicalSkillPath(): string {
    return path.resolve(__dirname, "..", "..", "skill", SKILL_FILE_NAME);
}

export function readCanonicalSkill(): string {
    const filePath = resolveCanonicalSkillPath();
    if (!fs.existsSync(filePath)) {
        throw new Error(`Canonical skill file not found: ${filePath}`);
    }
    return fs.readFileSync(filePath, "utf8");
}
