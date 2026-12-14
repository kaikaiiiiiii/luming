import { CompileResult, Diagnostic, RuntimeLayoutNode, RuntimeNode } from "./types";

/**
 * Default visual language: Microsoft Fluent 2.
 * Per-hierarchy-level accent colors come from the Fluent 2 shared palette
 * (brand blue, purple, green, orange, red, teal); surfaces use the Fluent
 * medium corner radius and elevation-4 shadow; text uses Segoe UI.
 */
const LEVEL_COLORS = ["#0F6CBD", "#8661C5", "#12A15E", "#F7630C", "#C50F1F", "#00B7C3"];

/** Fluent 2 elevation 4: layered, soft, directional. */
const FLUENT_SHADOW = "0 1px 2px rgba(0, 0, 0, 0.14), 0 0 2px rgba(0, 0, 0, 0.12)";

function levelBorderColor(level: number): string {
    return LEVEL_COLORS[level % LEVEL_COLORS.length];
}

function styleRecordToInline(styles: Record<string, string>): string {
    const entries = Object.entries(styles);
    if (entries.length === 0) {
        return "";
    }
    // Style values come straight from author input (including `css属性 值`),
    // so they must be escaped before being placed in an HTML attribute:
    // a `"` would otherwise close `style="..."` and allow attribute/element
    // injection. HTML entity decoding restores the exact CSS value.
    return entries
        .map(([key, value]) => `${escapeHtml(key)}: ${escapeHtml(sanitizeStyleValue(value))};`)
        .join(" ");
}

/** C0/C1 control characters (except CSS whitespace) are replaced so raw ESC
 *  sequences can never reach the terminal or the generated HTML byte stream. */
function sanitizeStyleValue(value: string): string {
    return value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f]/g, " ");
}

function stripControlChars(value: string): string {
    return value.replace(/[\u0000-\u001f\u007f-\u009f]/g, "");
}

function escapeHtml(value: string): string {
    return value
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/\"/g, "&quot;")
        .replace(/'/g, "&#39;");
}

function renderRuntimeEntity(node: RuntimeNode, level: number, flexChild = false): string {
    const styles: Record<string, string> = {
        ...{
            border: `1px solid ${levelBorderColor(level)}`,
            padding: "8px",
            margin: "6px",
            "border-radius": "8px",
            "background-color": "#ffffff",
            "box-shadow": FLUENT_SHADOW,
        },
        ...node.styles,
    };
    // `+` 水平组的子项默认横向等分；显式设置过 width / flex 的子项保留自己的设定。
    if (flexChild && !Object.prototype.hasOwnProperty.call(node.styles, "width")
        && !Object.prototype.hasOwnProperty.call(node.styles, "flex")) {
        styles.flex = "1 1 0";
    }

    const label = `<div class="luming-label">${escapeHtml(node.templateName)}${node.terminated ? " (Terminus)" : ""
        }</div>`;
    const content = node.content ? renderLayoutNode(node.content, level + 1) : "";

    return `<div class="luming-node level-${level}" style="${styleRecordToInline(styles)}">${label}${content}</div>`;
}

function renderLayoutNode(node: RuntimeLayoutNode, level: number, flexChild = false): string {
    if (node.kind === "entity") {
        return renderRuntimeEntity(node.node, level, flexChild);
    }

    const direction = node.direction === "row" ? "row" : "column";
    const children = node.children
        .map((child) => renderLayoutNode(child, level, node.direction === "row"))
        .join("");
    return `<div class="luming-group" style="display:flex; flex-direction:${direction}; align-items:stretch; gap:6px;">${children}</div>`;
}

/**
 * Legacy preview entry point kept for API compatibility. It is a thin wrapper
 * around renderPageHtml (the single renderer used by the CLI) so that there is
 * exactly one page-rendering implementation to test and maintain.
 */
export function renderPreviewHtml(result: CompileResult): string {
    return renderPageHtml(result, {
        fullDocument: true,
        includeDiagnostics: true,
        title: "Luming Preview",
    });
}

function renderDiagnosticItems(diagnostics: Diagnostic[]): string {
    return diagnostics
        .map((d) => `<li>[${d.level}] ${escapeHtml(stripControlChars(d.message))}</li>`)
        .join("");
}

/**
 * Pure mode: emit only the styles the author wrote. Layout-essential flex
 * properties are still added on layout groups so the structure stays valid.
 */
function renderPureEntity(node: RuntimeNode): string {
    const style = styleRecordToInline(node.styles);
    const content = node.content ? renderPageNode(node.content, true) : "";
    return `<div${style ? ` style="${style}"` : ""}>${content}</div>`;
}

function renderPageNode(
    node: RuntimeLayoutNode,
    pure: boolean,
    level = 0,
    flexChild = false
): string {
    if (node.kind === "entity") {
        return pure
            ? renderPureEntity(node.node)
            : renderRuntimeEntity(node.node, level, flexChild);
    }

    const direction = node.direction === "row" ? "row" : "column";
    if (pure) {
        const children = node.children.map((child) => renderPageNode(child, true)).join("");
        return `<div style="display: flex; flex-direction: ${direction};">${children}</div>`;
    }

    // `+` 水平组的子项默认横向等分（与 renderLayoutNode 的规则一致）。
    const children = node.children
        .map((child) => renderPageNode(child, false, level, node.direction === "row"))
        .join("");
    return `<div class="luming-group" style="display:flex; flex-direction:${direction}; align-items:stretch; gap:6px;">${children}</div>`;
}

export interface RenderHtmlOptions {
    /** Emit only explicitly declared styles plus layout-essential flex properties. */
    pure?: boolean;
    /** Wrap the fragment in a complete HTML document. */
    fullDocument?: boolean;
    /** Append the diagnostic list to the output (preview only). */
    includeDiagnostics?: boolean;
    title?: string;
}

/**
 * Render the single page root as an HTML fragment (default) or a complete
 * document (`fullDocument`). Visual mode applies Luming's default look; pure
 * mode respects only the author's styles.
 */
export function renderPageHtml(result: CompileResult, options: RenderHtmlOptions = {}): string {
    const pure = options.pure === true;
    const root = result.page;
    const body = root ? renderPageNode(root, pure) : "";
    const fragment = `<div class="luming-page">${body}</div>`;
    const diagnostics = options.includeDiagnostics
        ? renderDiagnosticItems(result.diagnostics)
        : "";

    if (!options.fullDocument) {
        return fragment;
    }

    const title = escapeHtml(options.title ?? "Luming");
    const css = pure
        ? ""
        : `      body { font-family: "Segoe UI", "Segoe UI Web (West European)", -apple-system, BlinkMacSystemFont, sans-serif; margin: 16px; background: #fafafa; color: #242424; }
      .luming-page { display: flex; flex-direction: column; }
      .luming-label { font-size: 12px; color: #616161; margin-bottom: 6px; font-weight: 600; }
      .luming-diags { background: #fff7ed; border: 1px solid #fdba74; border-radius: 8px; padding: 10px 14px; }
      .luming-diags h2 { margin: 0 0 8px; font-size: 14px; }
      .luming-diags ul { margin: 0; padding-left: 18px; }`;
    // Pure mode adds no default styles at all, so do not emit an empty
    // <style> block either.
    const styleBlock = css ? `    <style>\n${css}\n    </style>\n` : "";

    return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${title}</title>
${styleBlock}  </head>
  <body>
    ${fragment}
    ${diagnostics ? `<aside class="luming-diags"><h2>Diagnostics</h2><ul>${diagnostics}</ul></aside>` : ""}
  </body>
</html>`;
}
