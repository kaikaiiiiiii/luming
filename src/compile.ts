import { parse } from "./parser";
import {
    CompileOptions,
    CompileResult,
    Diagnostic,
    ExpressionNode,
    ParsedDocument,
    RuntimeNode,
    RuntimeLayoutNode,
    StructureStatement,
    StylePair,
    TemplateDefinition,
} from "./types";

interface ExpandBudget {
    nodes: number;
    maxNodes: number;
    maxDepth: number;
    exceeded: boolean;
    reported: boolean;
    depthReported: boolean;
}

/**
 * Safety valve against runaway expansion: `A [B B]` / `B [C C]` / ... doubles the
 * number of runtime nodes with every level. Without a budget a few hundred bytes
 * of legal input can exhaust the heap.
 */
const DEFAULT_MAX_NODES = 200_000;

/**
 * Maximum ancestor-chain depth for one expansion. The parser already caps
 * written nesting, but a chain of single-reference lines (`X0 [X1]`,
 * `X1 [X2]`, ...) grows only the runtime path, so it needs its own limit.
 */
const DEFAULT_MAX_DEPTH = 1000;

function getTemplate(
    document: ParsedDocument,
    name: string
): TemplateDefinition | undefined {
    return Object.prototype.hasOwnProperty.call(document.templates, name)
        ? document.templates[name]
        : undefined;
}

/**
 * Content resolution for a container occurrence (position has written interior):
 * a declaration from a LATER line overrides the written interior (cross-line
 * override may reach into a scene line); otherwise the written interior applies
 * as written (same-line declarations are parallel and never override it).
 */
function resolveContainerContent(
    name: string,
    written: ExpressionNode,
    sceneLine: number,
    document: ParsedDocument
): ExpressionNode {
    const later = lastDeclarationAfter(name, sceneLine, document);
    return later ? later.content : written;
}

/**
 * Content resolution for a bare occurrence: the latest declaration from a LATER
 * line wins; otherwise the latest declaration from an EARLIER line (same-line
 * written interiors never leak into bare sibling positions); otherwise empty.
 */
function resolveBareContent(
    name: string,
    sceneLine: number,
    document: ParsedDocument
): ExpressionNode | null {
    const later = lastDeclarationAfter(name, sceneLine, document);
    if (later) {
        return later.content;
    }
    const template = getTemplate(document, name);
    if (!template) {
        return null;
    }
    const earlier = template.interiorDeclarations.filter(
        (declaration) => declaration.line < sceneLine
    );
    if (earlier.length > 0) {
        return earlier[earlier.length - 1].content;
    }
    return null;
}

function lastDeclarationAfter(
    name: string,
    sceneLine: number,
    document: ParsedDocument
): { content: ExpressionNode } | null {
    const template = getTemplate(document, name);
    if (!template) {
        return null;
    }
    const later = template.interiorDeclarations.filter(
        (declaration) => declaration.line > sceneLine
    );
    if (later.length > 0) {
        return later[later.length - 1];
    }
    return null;
}

function mergeStyles(
    template: TemplateDefinition | undefined,
    inlineStyles: StylePair[] | undefined
): Record<string, string> {
    const styles: Record<string, string> = { ...(template?.styles ?? {}) };
    for (const pair of inlineStyles ?? []) {
        styles[pair.key] = pair.value;
    }
    return styles;
}

function makeNode(
    name: string,
    inlineStyles: StylePair[] | undefined,
    document: ParsedDocument,
    diagnostics: Diagnostic[]
): RuntimeNode {
    const template = getTemplate(document, name);
    if (!template) {
        diagnostics.push({
            level: "error",
            message: `Unknown template: ${name}`,
        });
        return { templateName: name, content: null, styles: {}, terminated: false };
    }
    return {
        templateName: name,
        content: null,
        styles: mergeStyles(template, inlineStyles),
        terminated: false,
    };
}

function makeTerminus(
    name: string,
    document: ParsedDocument
): RuntimeNode {
    return {
        templateName: name,
        content: null,
        styles: { ...(getTemplate(document, name)?.styles ?? {}) },
        terminated: true,
    };
}

function minimalLayoutNode(
    expression: ExpressionNode,
    document: ParsedDocument,
    diagnostics: Diagnostic[]
): RuntimeLayoutNode {
    if (expression.kind === "group") {
        return { kind: "group", direction: expression.direction, children: [] };
    }
    return {
        kind: "entity",
        node: makeNode(expression.name, expression.inlineStyles, document, diagnostics),
    };
}

function expandExpr(
    expression: ExpressionNode,
    sceneLine: number,
    document: ParsedDocument,
    diagnostics: Diagnostic[],
    path: string[],
    budget: ExpandBudget
): RuntimeLayoutNode {
    if (budget.exceeded) {
        return minimalLayoutNode(expression, document, diagnostics);
    }
    if (path.length > budget.maxDepth) {
        budget.exceeded = true;
        if (!budget.depthReported) {
            budget.depthReported = true;
            diagnostics.push({
                level: "error",
                message:
                    `Document expansion exceeded depth ${budget.maxDepth}; ` +
                    "expansion was truncated (possible runaway nesting)",
            });
        }
        return minimalLayoutNode(expression, document, diagnostics);
    }
    budget.nodes += 1;
    if (budget.nodes > budget.maxNodes) {
        budget.exceeded = true;
        if (!budget.reported) {
            budget.reported = true;
            diagnostics.push({
                level: "error",
                message:
                    `Document expansion exceeded ${budget.maxNodes} nodes; ` +
                    "expansion was truncated (possible runaway reference expansion)",
            });
        }
        return minimalLayoutNode(expression, document, diagnostics);
    }
    if (expression.kind === "group") {
        return {
            kind: "group",
            direction: expression.direction,
            children: expression.children.map((child) =>
                expandExpr(child, sceneLine, document, diagnostics, path, budget)
            ),
        };
    }

    if (expression.kind === "container") {
        const node = makeNode(expression.name, expression.inlineStyles, document, diagnostics);
        const content = resolveContainerContent(
            expression.name,
            expression.content,
            sceneLine,
            document
        );
        path.push(expression.name);
        node.content = content
            ? expandExpr(content, sceneLine, document, diagnostics, path, budget)
            : null;
        path.pop();
        return { kind: "entity", node };
    }

    // Bare occurrence: recursion truncation check before fetching a definition.
    if (path.includes(expression.name)) {
        return { kind: "entity", node: makeTerminus(expression.name, document) };
    }
    const node = makeNode(expression.name, expression.inlineStyles, document, diagnostics);
    const content = resolveBareContent(expression.name, sceneLine, document);
    path.push(expression.name);
    node.content = content
        ? expandExpr(content, sceneLine, document, diagnostics, path, budget)
        : null;
    path.pop();
    return { kind: "entity", node };
}

interface TopLevelUnit {
    statement: StructureStatement;
    tops: string[];
}

/**
 * Page composition (docs/parse-rule.md §4): process structure lines in document
 * order; a line contributes a top-level unit if any of its top-level subjects is
 * unplaced; a multi-subject line whose subjects are all placed REPLACES the most
 * recent unit sharing a subject; a single-subject line for a placed entity is
 * declaration-only. The surviving units compose the single page root.
 */
function selectTopLevelUnits(statements: StructureStatement[]): TopLevelUnit[] {
    const units: TopLevelUnit[] = [];
    const placed = new Set<string>();

    for (const statement of statements) {
        const tops = statement.topLevelEntities;
        const allPlaced = tops.every((name) => placed.has(name));

        if (!allPlaced) {
            units.push({ statement, tops });
        } else if (tops.length >= 2) {
            let replaced = false;
            for (let i = units.length - 1; i >= 0; i -= 1) {
                if (units[i].tops.some((name) => tops.includes(name))) {
                    units[i] = { statement, tops };
                    replaced = true;
                    break;
                }
            }
            if (!replaced) {
                units.push({ statement, tops });
            }
        }

        collectEntityNames(statement.expression, placed);
    }

    return units;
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

/** Wrap a list of top-level trees into the single page root: one tree passes
 *  through; several disjoint units compose a vertical group (document order),
 *  matching the natural top-down flow of an HTML document. */
function composePageRoot(trees: RuntimeLayoutNode[]): RuntimeLayoutNode | null {
    if (trees.length === 0) {
        return null;
    }
    if (trees.length === 1) {
        return trees[0];
    }
    return { kind: "group", direction: "column", children: trees };
}

export function compile(
    source: string,
    options: CompileOptions = {}
): CompileResult {
    const document = parse(source);
    const diagnostics: Diagnostic[] = [...document.diagnostics];
    const mode = options.mode ?? "preview";
    const budget: ExpandBudget = {
        nodes: 0,
        maxNodes: DEFAULT_MAX_NODES,
        maxDepth: DEFAULT_MAX_DEPTH,
        exceeded: false,
        reported: false,
        depthReported: false,
    };

    const compileResult: CompileResult = {
        mode,
        document,
        page: null,
        unitLineNumbers: [],
        diagnostics,
    };

    const structureStatements = document.statements.filter(
        (statement): statement is StructureStatement => statement.kind === "structure"
    );

    if (structureStatements.length === 0) {
        const unitTrees = document.templateOrder.map((name) => {
            const node = makeNode(name, undefined, document, diagnostics);
            const content = resolveBareContent(name, 0, document);
            node.content = content
                ? expandExpr(content, 0, document, diagnostics, [name], budget)
                : null;
            return { kind: "entity" as const, node };
        });
        compileResult.page = composePageRoot(unitTrees);
        compileResult.unitLineNumbers = [];
        return compileResult;
    }

    const units = selectTopLevelUnits(structureStatements);
    const expandedUnits = units.map((unit) => ({
        tree: expandExpr(
            unit.statement.expression,
            unit.statement.line,
            document,
            diagnostics,
            [],
            budget
        ),
        line: unit.statement.line,
    }));

    // One .luming document is exactly one page (docs/parse-rule.md §4):
    // surviving top-level units compose the single page root in document order.
    const pageRoot = composePageRoot(expandedUnits.map((unit) => unit.tree));
    compileResult.page = pageRoot;
    compileResult.unitLineNumbers = expandedUnits.map((unit) => unit.line);
    return compileResult;
}

export function parseAndCompile(
    source: string,
    options: CompileOptions = {}
): CompileResult {
    return compile(source, options);
}
