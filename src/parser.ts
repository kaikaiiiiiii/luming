import { resolveStyleToken } from "./style";
import {
    Diagnostic,
    EntityExpr,
    ExpressionNode,
    GroupExpr,
    ParsedDocument,
    ParsedStatement,
    StructureStatement,
    StylePair,
    StyleStatement,
    TemplateDefinition,
} from "./types";

type TokenType = "name" | "plus" | "slash" | "lbracket" | "rbracket" | "lparen" | "rparen";

interface Token {
    type: TokenType;
    value: string;
    index: number;
    inlineStyles?: StylePair[];
}

const HTML_SPECIAL_RE = /["<>&]/;

const ASCII_LETTER_RE = /^[A-Za-z]$/;
const ASCII_DIGIT_RE = /^[0-9]$/;
const LETTER_RE = /^\p{L}$/u;
const HAN_RE = /^\p{Script=Han}$/u;
const HIRAGANA_RE = /^\p{Script=Hiragana}$/u;
const KATAKANA_RE = /^\p{Script=Katakana}$/u;
const HANGUL_SYLLABLE_RE = /^[\uAC00-\uD7A3]$/;

/** Read one Unicode code point as a string (surrogate pairs stay intact). */
function readChar(source: string, index: number): string {
    const codePoint = source.codePointAt(index);
    return codePoint === undefined ? "" : String.fromCodePoint(codePoint);
}

/**
 * Entity-name characters: ASCII Latin, Han, Hiragana, Katakana (precomposed
 * single code points), precomposed Hangul syllables, `_`, and `ー`.
 * Combining marks and other scripts are intentionally excluded.
 */
function isNameStartChar(char: string): boolean {
    if (!char) {
        return false;
    }
    if (char === "_" || char === "\u30FC") {
        return true;
    }
    if (ASCII_LETTER_RE.test(char) || HANGUL_SYLLABLE_RE.test(char)) {
        return true;
    }
    return LETTER_RE.test(char)
        && (HAN_RE.test(char) || HIRAGANA_RE.test(char) || KATAKANA_RE.test(char));
}

function isNameChar(char: string): boolean {
    return isNameStartChar(char) || ASCII_DIGIT_RE.test(char);
}

/**
 * Style values are serialized into an HTML `style` attribute by the renderer,
 * where `"` `<` `>` `&` must become entities. The escaping is lossless (browsers
 * decode entities before CSS parsing), but authors should be told when their
 * value relies on such characters.
 */
function warnHtmlSpecialStyleValue(
    value: string,
    line: number,
    diagnostics: Diagnostic[]
): void {
    if (!HTML_SPECIAL_RE.test(value)) {
        return;
    }
    diagnostics.push({
        level: "warning",
        line,
        message:
            `样式值包含 HTML 特殊字符（" < > &），输出时会按 HTML 实体转义` +
            `（浏览器渲染时还原，CSS 语义不变）: ${value}`,
    });
}

class ExpressionParser {
    private readonly tokens: Token[];
    private index = 0;
    private depth = 0;
    private static readonly MAX_DEPTH = 1000;

    constructor(tokens: Token[]) {
        this.tokens = tokens;
    }

    parseRoot(allowImplicitPlus = false): ExpressionNode {
        const expr = this.parseSlash(allowImplicitPlus);
        if (!this.eof()) {
            const token = this.peek();
            const msg = token
                ? `Unexpected token '${token.value}' at ${token.index}`
                : "Unexpected EOF";
            throw new Error(msg);
        }
        return expr;
    }

    private parseSlash(allowImplicitPlus: boolean): ExpressionNode {
        this.depth += 1;
        if (this.depth > ExpressionParser.MAX_DEPTH) {
            throw new Error(`Nesting too deep (max ${ExpressionParser.MAX_DEPTH})`);
        }
        try {
            const nodes: ExpressionNode[] = [this.parsePlus(allowImplicitPlus)];

            while (this.match("slash")) {
                this.consume("slash");
                nodes.push(this.parsePlus(allowImplicitPlus));
            }

            return collapseGroup("column", nodes);
        } finally {
            this.depth -= 1;
        }
    }

    private parsePlus(allowImplicitPlus: boolean): ExpressionNode {
        const nodes: ExpressionNode[] = [this.parsePostfix(allowImplicitPlus)];

        while (true) {
            if (this.match("plus")) {
                this.consume("plus");
                nodes.push(this.parsePostfix(allowImplicitPlus));
                continue;
            }

            if (allowImplicitPlus && this.isPrimaryStart(this.peek())) {
                nodes.push(this.parsePostfix(allowImplicitPlus));
                continue;
            }

            break;
        }

        return collapseGroup("row", nodes);
    }

    private parsePostfix(allowImplicitPlus: boolean): ExpressionNode {
        let node = this.parsePrimary(allowImplicitPlus);

        while (this.match("lbracket")) {
            this.consume("lbracket");
            const content = this.parseSlash(true);
            this.consume("rbracket");

            if (node.kind !== "entity") {
                throw new Error("Only entity can be used as container target before '[]'");
            }

            node = {
                kind: "container",
                name: node.name,
                content,
                inlineStyles: node.inlineStyles,
            };
        }

        return node;
    }

    private parsePrimary(allowImplicitPlus: boolean): ExpressionNode {
        const token = this.peek();
        if (!token) {
            throw new Error("Unexpected end of expression");
        }

        if (token.type === "name") {
            this.index += 1;
            const entity: EntityExpr = { kind: "entity", name: token.value };
            if (token.inlineStyles && token.inlineStyles.length > 0) {
                entity.inlineStyles = token.inlineStyles;
            }
            return entity;
        }

        if (token.type === "lparen") {
            this.index += 1;
            const expr = this.parseSlash(allowImplicitPlus);
            this.consume("rparen");
            return expr;
        }

        throw new Error(`Unexpected token '${token.value}' at ${token.index}`);
    }

    private isPrimaryStart(token: Token | undefined): boolean {
        return token?.type === "name" || token?.type === "lparen";
    }

    private match(type: TokenType): boolean {
        return this.peek()?.type === type;
    }

    private consume(type: TokenType): Token {
        const token = this.peek();
        if (!token || token.type !== type) {
            const value = token?.value ?? "EOF";
            throw new Error(`Expected ${type}, found '${value}'`);
        }
        this.index += 1;
        return token;
    }

    private peek(): Token | undefined {
        return this.tokens[this.index];
    }

    private eof(): boolean {
        return this.index >= this.tokens.length;
    }
}

function ensureTemplate(
    templates: Record<string, TemplateDefinition>,
    templateOrder: string[],
    name: string,
    line: number
): TemplateDefinition {
    // Use an own-property check: `templates` is (or may be) a plain object whose
    // prototype exposes members such as `constructor` / `toString`, and those are
    // legal ASCII entity names per the specification.
    const existing = Object.prototype.hasOwnProperty.call(templates, name)
        ? templates[name]
        : undefined;
    if (existing) {
        return existing;
    }

    const created: TemplateDefinition = {
        name,
        firstDefinedLine: line,
        interiorDeclarations: [],
        styles: Object.create(null) as Record<string, string>,
    };
    templates[name] = created;
    templateOrder.push(name);
    return created;
}

function collapseGroup(direction: "row" | "column", nodes: ExpressionNode[]): ExpressionNode {
    if (nodes.length === 1) {
        return nodes[0];
    }

    const flattened: ExpressionNode[] = [];
    for (const node of nodes) {
        if (node.kind === "group" && node.direction === direction) {
            flattened.push(...node.children);
        } else {
            flattened.push(node);
        }
    }

    return { kind: "group", direction, children: flattened };
}

interface StyleBlockScan {
    tokens: string[];
    end: number;
}

/** True when `Name:` (a possible style anchor) starts at `index`. */
function isNameAnchorAt(source: string, index: number): boolean {
    const first = readChar(source, index);
    if (!isNameStartChar(first)) {
        return false;
    }
    let cursor = index + first.length;
    while (cursor < source.length) {
        const char = readChar(source, cursor);
        if (!isNameChar(char)) {
            break;
        }
        cursor += char.length;
    }
    while (cursor < source.length && /\s/.test(source[cursor])) {
        cursor += 1;
    }
    return source[cursor] === ":";
}

/** Match a leading `Name:` anchor at the start of a line. */
function matchLeadingAnchor(line: string): { name: string; colonIndex: number } | null {
    const first = readChar(line, 0);
    if (!isNameStartChar(first)) {
        return null;
    }
    let cursor = first.length;
    while (cursor < line.length) {
        const char = readChar(line, cursor);
        if (!isNameChar(char)) {
            break;
        }
        cursor += char.length;
    }
    const name = line.slice(0, cursor);
    while (cursor < line.length && /\s/.test(line[cursor])) {
        cursor += 1;
    }
    if (line[cursor] !== ":") {
        return null;
    }
    return { name, colonIndex: cursor };
}

/**
 * Scan a style block starting right after its `:`. A valid block is one or
 * more `<style>;` units; the block ends at the last top-level `;` before the
 * next `Name:` anchor, a structure terminator, or end of line. A `;` inside
 * parentheses or quotes is part of the value. The text after the last `;` is
 * left to the structure parser.
 */
function scanStyleBlock(source: string, start: number): StyleBlockScan {
    let index = start;
    let depth = 0;
    let quote: string | null = null;
    let escaped = false;
    let lastSemicolon = -1;
    let tokenStart = start;
    const tokens: string[] = [];

    while (index < source.length) {
        const char = readChar(source, index);

        if (quote !== null) {
            if (escaped) {
                escaped = false;
            } else if (char === "\\") {
                escaped = true;
            } else if (char === quote) {
                quote = null;
            }
            index += char.length;
            continue;
        }

        if (char === "\"" || char === "'") {
            quote = char;
            index += char.length;
            continue;
        }

        if (char === "(") {
            depth += 1;
            index += char.length;
            continue;
        }

        if (char === ")") {
            if (depth === 0) {
                break;
            }
            depth -= 1;
            index += char.length;
            continue;
        }

        if (depth > 0) {
            index += char.length;
            continue;
        }

        if (char === ";") {
            const token = source.slice(tokenStart, index).trim();
            if (token) {
                tokens.push(token);
            }
            lastSemicolon = index;
            tokenStart = index + 1;
            index += 1;
            continue;
        }

        // Only after a completed style unit can a `Name:` start a new anchor.
        if (lastSemicolon !== -1 && isNameAnchorAt(source, index)) {
            break;
        }

        if (char === "+" || char === "/" || char === "[" || char === "]") {
            break;
        }

        index += char.length;
    }

    if (lastSemicolon === -1) {
        throw new Error("Style block must end with ';'");
    }
    if (tokens.length === 0) {
        throw new Error("Style block must contain at least one '<style>;'");
    }
    return { tokens, end: lastSemicolon + 1 };
}

function resolveInlineStyles(
    tokens: string[],
    lineNumber: number,
    diagnostics: Diagnostic[]
): StylePair[] {
    const pairs: StylePair[] = [];
    for (const token of tokens) {
        const resolved = resolveStyleToken(token);
        if (!resolved) {
            diagnostics.push({
                level: "warning",
                line: lineNumber,
                message: `Unsupported style token: ${token}`,
            });
            continue;
        }
        for (const item of resolved) {
            pairs.push({ key: item.key, value: item.value });
            warnHtmlSpecialStyleValue(item.value, lineNumber, diagnostics);
        }
    }
    return pairs;
}

function tokenizeStructure(
    input: string,
    lineNumber: number,
    diagnostics: Diagnostic[]
): Token[] {
    const tokens: Token[] = [];
    let index = 0;

    while (index < input.length) {
        const char = readChar(input, index);
        if (/\s/.test(char)) {
            index += char.length;
            continue;
        }

        if (char === "+") {
            tokens.push({ type: "plus", value: char, index });
            index += char.length;
            continue;
        }

        if (char === "/") {
            tokens.push({ type: "slash", value: char, index });
            index += char.length;
            continue;
        }

        if (char === "[") {
            tokens.push({ type: "lbracket", value: char, index });
            index += char.length;
            continue;
        }

        if (char === "]") {
            tokens.push({ type: "rbracket", value: char, index });
            index += char.length;
            continue;
        }

        if (char === "(") {
            tokens.push({ type: "lparen", value: char, index });
            index += char.length;
            continue;
        }

        if (char === ")") {
            tokens.push({ type: "rparen", value: char, index });
            index += char.length;
            continue;
        }

        if (isNameStartChar(char)) {
            const start = index;
            index += char.length;
            while (index < input.length) {
                const next = readChar(input, index);
                if (!isNameChar(next)) {
                    break;
                }
                index += next.length;
            }
            const value = input.slice(start, index);

            // Inline style anchor: `Name: tokens` (optional spaces before the colon).
            let probe = index;
            while (probe < input.length && /\s/.test(input[probe])) {
                probe += 1;
            }
            if (input[probe] === ":") {
                const { tokens: styleTokens, end } = scanStyleBlock(input, probe + 1);
                tokens.push({
                    type: "name",
                    value,
                    index: start,
                    inlineStyles: resolveInlineStyles(styleTokens, lineNumber, diagnostics),
                });
                index = end;
                continue;
            }

            tokens.push({ type: "name", value, index: start });
            continue;
        }

        throw new Error(`Invalid character '${char}' at ${index}`);
    }

    return tokens;
}

function collectEntityNames(expression: ExpressionNode, out: Set<string>): void {
    if (expression.kind === "entity") {
        out.add(expression.name);
        return;
    }

    if (expression.kind === "container") {
        out.add(expression.name);
        collectEntityNames(expression.content, out);
        return;
    }

    for (const child of expression.children) {
        collectEntityNames(child, out);
    }
}

function topLevelEntities(expression: ExpressionNode): string[] {
    if (expression.kind === "entity") {
        return [expression.name];
    }
    if (expression.kind === "container") {
        return [expression.name];
    }
    return expression.children.flatMap((child) => topLevelEntities(child));
}

function recordDeclarations(
    expression: ExpressionNode,
    lineNumber: number,
    order: { value: number },
    templates: Record<string, TemplateDefinition>,
    templateOrder: string[]
): void {
    if (expression.kind === "entity") {
        ensureTemplate(templates, templateOrder, expression.name, lineNumber);
        return;
    }

    if (expression.kind === "container") {
        const template = ensureTemplate(templates, templateOrder, expression.name, lineNumber);
        template.interiorDeclarations.push({
            line: lineNumber,
            order: order.value++,
            content: expression.content,
        });
        recordDeclarations(expression.content, lineNumber, order, templates, templateOrder);
        return;
    }

    for (const child of expression.children) {
        recordDeclarations(child, lineNumber, order, templates, templateOrder);
    }
}

function parseStructureLine(
    structurePart: string,
    lineNumber: number,
    templates: Record<string, TemplateDefinition>,
    templateOrder: string[],
    diagnostics: Diagnostic[]
): StructureStatement | null {
    try {
        const tokens = tokenizeStructure(structurePart, lineNumber, diagnostics);
        if (tokens.length === 0) {
            return null;
        }
        const expression = new ExpressionParser(tokens).parseRoot();
        recordDeclarations(expression, lineNumber, { value: 0 }, templates, templateOrder);

        const names = new Set<string>();
        collectEntityNames(expression, names);
        for (const name of names) {
            ensureTemplate(templates, templateOrder, name, lineNumber);
        }

        return {
            kind: "structure",
            line: lineNumber,
            raw: structurePart,
            topLevelEntities: topLevelEntities(expression),
            expression,
        };
    } catch (error) {
        diagnostics.push({
            level: "error",
            line: lineNumber,
            message: error instanceof Error ? error.message : "Structure parse failed",
        });
        return null;
    }
}

export function parse(source: string): ParsedDocument {
    // Null-prototype maps keep entity names that collide with `Object.prototype`
    // members (`constructor`, `toString`, `valueOf`, ...) from resolving to
    // inherited functions.
    const templates: Record<string, TemplateDefinition> = Object.create(null);
    const templateOrder: string[] = [];
    const diagnostics: Diagnostic[] = [];
    const statements: ParsedStatement[] = [];

    const lines = source.split(/\r?\n/);
    lines.forEach((rawLine, index) => {
        const lineNumber = index + 1;
        const line = rawLine.trim();
        if (!line) {
            return;
        }

        // Leading `Name:` anchor = an entity-level style declaration; whatever
        // follows it (if anything) is a structure expression on the same line.
        const leadingAnchor = matchLeadingAnchor(line);
        let structurePart = line;
        if (leadingAnchor) {
            const name = leadingAnchor.name;
            let styleTokens: string[];
            let styleEnd: number;
            try {
                const scanned = scanStyleBlock(line, leadingAnchor.colonIndex + 1);
                styleTokens = scanned.tokens;
                styleEnd = scanned.end;
            } catch (error) {
                diagnostics.push({
                    level: "error",
                    line: lineNumber,
                    message: error instanceof Error ? error.message : "Style parse failed",
                });
                return;
            }
            const template = ensureTemplate(templates, templateOrder, name, lineNumber);
            for (const token of styleTokens) {
                const resolved = resolveStyleToken(token);
                if (!resolved) {
                    diagnostics.push({
                        level: "warning",
                        line: lineNumber,
                        message: `Unsupported style token: ${token}`,
                    });
                    continue;
                }
                for (const item of resolved) {
                    template.styles[item.key] = item.value;
                    warnHtmlSpecialStyleValue(item.value, lineNumber, diagnostics);
                }
            }
            statements.push({
                kind: "style",
                line: lineNumber,
                raw: line,
                entity: name,
                tokens: styleTokens,
            });
            const rest = line.slice(styleEnd);
            // A trailing structure after the anchor continues from the anchored
            // entity itself: `A: bg #fda;/Footer` ≡ style(A) + structure `A / Footer`.
            structurePart = rest.trim() ? name + rest : "";
        }

        const trimmed = structurePart.trim();
        if (!trimmed) {
            return;
        }
        const statement = parseStructureLine(
            trimmed,
            lineNumber,
            templates,
            templateOrder,
            diagnostics
        );
        if (statement) {
            statements.push(statement);
        }
    });

    for (const name of templateOrder) {
        const template = templates[name];
        if (template.interiorDeclarations.length >= 2) {
            const lineNumbers = template.interiorDeclarations
                .map((declaration) => declaration.line)
                .join("、");
            diagnostics.push({
                level: "warning",
                line: template.firstDefinedLine,
                message:
                    `${name} 的内部结构被声明 ${template.interiorDeclarations.length} 次` +
                    `（第 ${lineNumbers} 行），按行序后者生效；同行内的声明按书写位置各自呈现`,
            });
        }
    }

    return {
        source,
        statements,
        templates,
        templateOrder,
        diagnostics,
    };
}
