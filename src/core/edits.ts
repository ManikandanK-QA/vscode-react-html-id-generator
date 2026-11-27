/**
 * Pure helpers for turning a suggestion into inserted text.
 * Kept free of the `vscode` API so they can be unit tested.
 */

export interface Insertion {
    /** Offset where `text` must be inserted (may differ from the suggestion). */
    offset: number;
    text: string;
}

export function escapeAttribute(value: string): string {
    return value
        .replace(/&/g, '&amp;')
        .replace(/"/g, '&quot;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
}

function lineIndentBefore(text: string, position: number): string {
    let lineStart = position;
    while (lineStart > 0 && text[lineStart - 1] !== '\n') {
        lineStart -= 1;
    }

    let indentEnd = lineStart;
    while (indentEnd < text.length && (text[indentEnd] === ' ' || text[indentEnd] === '\t')) {
        indentEnd += 1;
    }

    return text.slice(lineStart, indentEnd);
}

/**
 * Work out exactly what to insert for a suggestion.
 *
 * - Single-line tags get ` attr="id"` before the closing bracket.
 * - Tags whose closing bracket sits on its own line get a new aligned line.
 * - Self-closing tags keep their ` />` formatting.
 */
export function planInsertion(
    text: string,
    offset: number,
    attributeName: string,
    identifier: string
): Insertion {
    const attribute = `${attributeName}="${escapeAttribute(identifier)}"`;

    if (offset <= 0) {
        return { offset: 0, text: `${attribute} ` };
    }

    const characterBefore = text[offset - 1];
    if (!/\s/.test(characterBefore)) {
        return { offset, text: ` ${attribute}` };
    }

    let whitespaceStart = offset;
    while (whitespaceStart > 0 && /\s/.test(text[whitespaceStart - 1])) {
        whitespaceStart -= 1;
    }
    const whitespace = text.slice(whitespaceStart, offset);

    if (!whitespace.includes('\n')) {
        // A single space already separates the new attribute.
        return { offset, text: attribute };
    }

    // Multi-line opening tag: keep the closing bracket on its own line and
    // align the new attribute with the previous one.
    const indent = lineIndentBefore(text, whitespaceStart);
    return { offset: whitespaceStart, text: `\n${indent}${attribute}` };
}
