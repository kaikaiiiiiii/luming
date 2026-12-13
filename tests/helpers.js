// Shared helpers for tests. Not a test file (excluded from node --test discovery).
const { compile } = require("../dist/src/compile.js");

/** Compact textual shape of an expression tree, e.g. "(column Header (row Sidebar Main[...]))". */
function shape(expr) {
    if (expr.kind === "entity") return expr.name;
    if (expr.kind === "container") return expr.name + "[" + shape(expr.content) + "]";
    return "(" + expr.direction + " " + expr.children.map(shape).join(" ") + ")";
}

/** Compact textual dump of a layout tree (entities carry ! when terminated). */
function dumpTree(node, indent = "") {
    if (node.kind === "entity") {
        const n = node.node;
        let line = indent + n.templateName + (n.terminated ? "!" : "");
        if (n.content) line += "\n" + dumpTree(n.content, indent + "  ");
        return line;
    }
    const dir = node.direction === "row" ? "(+)" : "(/)";
    return indent + dir + "\n" + node.children.map((c) => dumpTree(c, indent + "  ")).join("\n");
}

/** The single page root rendered as a 0/1-element list, convenient for assertions. */
function pageTrees(result) {
    return result.page ? [dumpTree(result.page)] : [];
}

function pageOf(source) {
    return pageTrees(compile(source, { mode: "preview" }));
}

module.exports = { shape, dumpTree, pageTrees, pageOf, compile };
