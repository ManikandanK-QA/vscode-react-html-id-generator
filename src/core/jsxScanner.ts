import { Node, Project, SyntaxKind, ts } from 'ts-morph';
import { ElementInfo } from './types';

/**
 * A single in-memory project is reused for every scan; files are created and
 * forgotten per call so long sessions do not leak memory.
 */
const project = new Project({
    useInMemoryFileSystem: true,
    skipAddingFilesFromTsConfig: true,
    skipFileDependencyResolution: true,
    compilerOptions: {
        jsx: ts.JsxEmit.React,
        allowJs: true,
        target: ts.ScriptTarget.ES2020,
        noLib: true,
    },
});

type OpeningLike = Node & {
    getTagNameNode(): Node;
    getAttributes(): Node[];
};

function isCustomComponent(tagName: string): boolean {
    return /^[A-Z]/.test(tagName) || tagName.includes('.');
}

function attributesOf(opening: OpeningLike): Record<string, string> {
    const attributes: Record<string, string> = {};

    for (const attribute of opening.getAttributes()) {
        if (!Node.isJsxAttribute(attribute)) {
            continue; // spread attribute, e.g. {...props}
        }
        const name = attribute.getNameNode().getText();
        const initializer = attribute.getInitializer();

        if (!initializer) {
            attributes[name] = '';
        } else if (Node.isStringLiteral(initializer)) {
            attributes[name] = initializer.getLiteralValue();
        } else {
            attributes[name] = initializer.getText();
        }
    }

    return attributes;
}

function directText(element: Node): string | undefined {
    if (!Node.isJsxElement(element)) {
        return undefined;
    }

    const chunks: string[] = [];
    for (const child of element.getJsxChildren()) {
        if (Node.isJsxText(child)) {
            const value = child.getText().replace(/\s+/g, ' ').trim();
            if (value) {
                chunks.push(value);
            }
        } else if (Node.isJsxExpression(child)) {
            const expression = child.getExpression();
            if (expression && Node.isStringLiteral(expression)) {
                chunks.push(expression.getLiteralValue());
            } else if (expression) {
                // Dynamic expression: the text is not stable enough for a locator.
                return undefined;
            }
        }
    }

    const text = chunks.join(' ').trim();
    return text || undefined;
}

function pathOf(node: Node): string {
    const parts: string[] = [];
    let current: Node | undefined = node;

    while (current) {
        if (Node.isJsxElement(current)) {
            parts.unshift(current.getOpeningElement().getTagNameNode().getText());
        } else if (Node.isJsxSelfClosingElement(current)) {
            parts.unshift(current.getTagNameNode().getText());
        }
        current = current.getParent();
    }

    return parts.join(' > ');
}

/** Compute the offset where a new attribute must be inserted. */
function insertOffsetFor(opening: OpeningLike, text: string, selfClosing: boolean): number {
    const end = opening.getEnd();

    if (selfClosing) {
        return text[end - 2] === '/' ? end - 2 : end - 1;
    }
    return text[end - 1] === '>' ? end - 1 : end;
}

/**
 * Scan a JSX/TSX document for elements that need a locator attribute.
 * Returns plain data with absolute offsets, sorted in document order.
 */
export function scanJsx(fileName: string, text: string): ElementInfo[] {
    const sourceFile = project.createSourceFile(fileName, text, { overwrite: true });
    const elements: ElementInfo[] = [];

    try {
        const openingElements = sourceFile.getDescendantsOfKind(SyntaxKind.JsxOpeningElement);
        for (const opening of openingElements) {
            const tagName = opening.getTagNameNode().getText();
            const parent = opening.getParent();
            const { line, column } = sourceFile.getLineAndColumnAtPos(opening.getStart());

            elements.push({
                tagName,
                text: parent ? directText(parent) : undefined,
                attributes: attributesOf(opening as OpeningLike),
                isCustomComponent: isCustomComponent(tagName),
                insertOffset: insertOffsetFor(opening as OpeningLike, text, false),
                line,
                column,
                path: pathOf(opening),
            });
        }

        const selfClosingElements = sourceFile.getDescendantsOfKind(SyntaxKind.JsxSelfClosingElement);
        for (const element of selfClosingElements) {
            const tagName = element.getTagNameNode().getText();
            const { line, column } = sourceFile.getLineAndColumnAtPos(element.getStart());

            elements.push({
                tagName,
                attributes: attributesOf(element as OpeningLike),
                isCustomComponent: isCustomComponent(tagName),
                insertOffset: insertOffsetFor(element as OpeningLike, text, true),
                line,
                column,
                path: pathOf(element),
            });
        }
    } finally {
        try {
            sourceFile.forget();
        } catch {
            /* not fatal */
        }
    }

    return elements.sort((a, b) => a.insertOffset - b.insertOffset);
}
