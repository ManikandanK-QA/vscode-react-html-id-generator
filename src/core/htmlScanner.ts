import { parseDocument } from 'htmlparser2';
import { ElementInfo } from './types';

const NON_CONTENT_TAGS = new Set(['script', 'style', 'noscript', 'template']);

/** Find the `>` that closes an opening tag, ignoring `>` inside quotes. */
export function findOpeningTagEnd(text: string, start: number): number {
    let quote = '';

    for (let index = start; index < text.length; index += 1) {
        const character = text[index];

        if (quote) {
            if (character === quote) {
                quote = '';
            }
            continue;
        }
        if (character === '"' || character === "'") {
            quote = character;
            continue;
        }
        if (character === '>') {
            return index;
        }
    }

    return -1;
}

function buildLineIndex(text: string): number[] {
    const starts = [0];
    for (let index = 0; index < text.length; index += 1) {
        if (text[index] === '\n') {
            starts.push(index + 1);
        }
    }
    return starts;
}

function positionAt(lineStarts: number[], offset: number): { line: number; column: number } {
    let low = 0;
    let high = lineStarts.length - 1;

    while (low < high) {
        const middle = Math.ceil((low + high) / 2);
        if (lineStarts[middle] <= offset) {
            low = middle;
        } else {
            high = middle - 1;
        }
    }

    return { line: low + 1, column: offset - lineStarts[low] + 1 };
}

function directText(node: any): string | undefined {
    const chunks: string[] = [];

    for (const child of node.children || []) {
        if (child.type === 'text') {
            const value = String(child.data || '').replace(/\s+/g, ' ').trim();
            if (value) {
                chunks.push(value);
            }
        }
    }

    const text = chunks.join(' ').trim();
    return text || undefined;
}

/**
 * Scan an HTML document for elements that need a locator attribute.
 * Returns plain data with absolute offsets, sorted in document order.
 */
export function scanHtml(_fileName: string, text: string): ElementInfo[] {
    const document = parseDocument(text, {
        withStartIndices: true,
        withEndIndices: true,
        lowerCaseTags: true,
        recognizeSelfClosing: true,
    });

    const lineStarts = buildLineIndex(text);
    const elements: ElementInfo[] = [];

    const walk = (node: any, ancestors: string[]) => {
        const children: any[] = node.children || [];

        for (const child of children) {
            if (child.type !== 'tag' && child.type !== 'script' && child.type !== 'style') {
                continue;
            }

            const tagName = String(child.name || '').toLowerCase();
            if (!tagName) {
                continue;
            }

            const start = typeof child.startIndex === 'number' ? child.startIndex : -1;
            if (start >= 0 && !NON_CONTENT_TAGS.has(tagName)) {
                const tagEnd = findOpeningTagEnd(text, start);
                if (tagEnd !== -1) {
                    const insertOffset = text[tagEnd - 1] === '/' ? tagEnd - 1 : tagEnd;
                    const { line, column } = positionAt(lineStarts, start);
                    const attributes: Record<string, string> = {};

                    for (const [name, value] of Object.entries(child.attribs || {})) {
                        attributes[name] = value === undefined || value === null ? '' : String(value);
                    }

                    elements.push({
                        tagName,
                        text: directText(child),
                        attributes,
                        isCustomComponent: false,
                        insertOffset,
                        line,
                        column,
                        path: [...ancestors, tagName].join(' > '),
                    });
                }
            }

            walk(child, [...ancestors, tagName]);
        }
    };

    walk(document, []);

    return elements.sort((a, b) => a.insertOffset - b.insertOffset);
}
