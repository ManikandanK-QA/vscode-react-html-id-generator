import * as vscode from 'vscode';
import { DocumentKind, IdOptions, IdSuggestion } from './types';
import { buildSuggestions } from './idFactory';
import { scanJsx } from './jsxScanner';
import { scanHtml } from './htmlScanner';

export const REACT_EXTENSIONS = ['.jsx', '.tsx'];
export const HTML_EXTENSIONS = ['.html', '.htm'];

export function readOptions(): IdOptions {
    const config = vscode.workspace.getConfiguration('idgen');
    const useDataTestId = config.get<boolean>('useDataTestId', true);
    const maxLength = config.get<number>('maxIdLength', 60);

    return {
        attributeName: useDataTestId ? 'data-testid' : 'id',
        prefix: config.get<string>('idPrefix', ''),
        maxLength: Math.min(120, Math.max(20, maxLength)),
        skipCustomComponents: config.get<boolean>('skipCustomComponents', false),
    };
}

export function detectKind(filePath: string): DocumentKind | undefined {
    const lower = filePath.toLowerCase();
    if (REACT_EXTENSIONS.some(extension => lower.endsWith(extension))) {
        return 'react';
    }
    if (HTML_EXTENSIONS.some(extension => lower.endsWith(extension))) {
        return 'html';
    }
    return undefined;
}

export function globFor(kind: DocumentKind): string {
    return kind === 'react' ? '**/*.{jsx,tsx}' : '**/*.{html,htm}';
}

export function scanText(
    fileName: string,
    text: string,
    kind: DocumentKind,
    taken: Set<string> = new Set<string>(),
    options: IdOptions = readOptions()
): IdSuggestion[] {
    const elements = kind === 'react' ? scanJsx(fileName, text) : scanHtml(fileName, text);
    return buildSuggestions(elements, options, taken);
}

export function scanDocument(
    document: vscode.TextDocument,
    kind: DocumentKind,
    taken: Set<string> = new Set<string>(),
    options: IdOptions = readOptions()
): IdSuggestion[] {
    return scanText(document.fileName, document.getText(), kind, taken, options);
}
