export type CompileMode = "preview";

export type DiagnosticLevel = "warning" | "error";

export interface Diagnostic {
    level: DiagnosticLevel;
    message: string;
    line?: number;
    column?: number;
}

export type LayoutDirection = "row" | "column";

/** A resolved style property pair (structural superset of style.ts's ResolvedStyleToken). */
export interface StylePair {
    key: string;
    value: string;
}

export interface EntityExpr {
    kind: "entity";
    name: string;
    /** Instance-scoped styles bound to this exact occurrence (inline `Name: ...;` anchor). */
    inlineStyles?: StylePair[];
}

export interface GroupExpr {
    kind: "group";
    direction: LayoutDirection;
    children: ExpressionNode[];
}

export interface ContainerExpr {
    kind: "container";
    name: string;
    content: ExpressionNode;
    /** Instance-scoped styles bound to this exact occurrence. */
    inlineStyles?: StylePair[];
}

export type ExpressionNode = EntityExpr | GroupExpr | ContainerExpr;

export interface StructureStatement {
    kind: "structure";
    line: number;
    raw: string;
    topLevelEntities: string[];
    expression: ExpressionNode;
}

export interface StyleStatement {
    kind: "style";
    line: number;
    raw: string;
    entity: string;
    tokens: string[];
}

export type ParsedStatement = StructureStatement | StyleStatement;

/**
 * One written `X[...]` occurrence: a declaration of X's interior.
 * `order` is the traversal index within its line (same-line declarations are parallel).
 */
export interface InteriorDeclaration {
    line: number;
    order: number;
    content: ExpressionNode;
}

export interface TemplateDefinition {
    name: string;
    firstDefinedLine: number;
    interiorDeclarations: InteriorDeclaration[];
    /** Entity-level styles, merged per property in line order. */
    styles: Record<string, string>;
}

export interface ParsedDocument {
    source: string;
    statements: ParsedStatement[];
    templates: Record<string, TemplateDefinition>;
    templateOrder: string[];
    diagnostics: Diagnostic[];
}

export interface RuntimeNode {
    templateName: string;
    content: RuntimeLayoutNode | null;
    styles: Record<string, string>;
    terminated: boolean;
}

export interface RuntimeLayoutGroup {
    kind: "group";
    direction: LayoutDirection;
    children: RuntimeLayoutNode[];
}

export interface RuntimeLayoutEntity {
    kind: "entity";
    node: RuntimeNode;
}

export type RuntimeLayoutNode = RuntimeLayoutGroup | RuntimeLayoutEntity;

export interface CompileOptions {
    mode?: CompileMode;
}

export interface CompileResult {
    mode: CompileMode;
    document: ParsedDocument;
    /** The single page root (null for an empty document). */
    page: RuntimeLayoutNode | null;
    /** Source line numbers of the top-level units that compose the page. */
    unitLineNumbers: number[];
    diagnostics: Diagnostic[];
}
