/**
 * Shared data structures used by the scanners, the id factory and the UI.
 *
 * This module intentionally has no dependency on the `vscode` API so it can be
 * unit tested with plain Node.
 */

export type DocumentKind = 'react' | 'html';

export interface ElementInfo {
    /** Lowercase HTML tag or the JSX tag as written (e.g. `Button`). */
    tagName: string;
    /** Direct text content of the element, if any. */
    text?: string;
    /** Attribute name -> raw value. */
    attributes: Record<string, string>;
    /** True for JSX tags such as `<SubmitButton />`. */
    isCustomComponent: boolean;
    /** Absolute offset in the document where the attribute must be inserted. */
    insertOffset: number;
    line: number;
    column: number;
    /** Human readable ancestry, e.g. `App > div > button`. */
    path: string;
}

export interface IdOptions {
    attributeName: 'id' | 'data-testid';
    prefix: string;
    maxLength: number;
    skipCustomComponents: boolean;
}

export interface IdSuggestion {
    tagName: string;
    suggestedId: string;
    attributeName: 'id' | 'data-testid';
    insertOffset: number;
    line: number;
    column: number;
    path: string;
    reason: string;
    selected: boolean;
}

export interface ScannedFile {
    /** Absolute file system path, also used as the webview key. */
    filePath: string;
    /** `vscode.TextDocument.version` at scan time, used to detect edits. */
    version: number;
    kind: DocumentKind;
    suggestions: IdSuggestion[];
}
