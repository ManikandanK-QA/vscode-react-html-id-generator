import * as vscode from 'vscode';
import { planInsertion } from './edits';
import { IdSuggestion } from './types';

/**
 * Insert locator attributes with a single workspace edit so the whole change
 * is one undo step.
 *
 * @param expectedVersion when provided, the edit is refused if the document was
 * modified after it was scanned (offsets would be stale).
 */
export async function applySuggestions(
    uri: vscode.Uri,
    suggestions: IdSuggestion[],
    expectedVersion?: number
): Promise<number> {
    if (suggestions.length === 0) {
        return 0;
    }

    const document = await vscode.workspace.openTextDocument(uri);

    if (expectedVersion !== undefined && document.version !== expectedVersion) {
        throw new Error('The file changed after it was scanned. Refresh the suggestions and try again.');
    }

    const text = document.getText();
    const edit = new vscode.WorkspaceEdit();
    const usedOffsets = new Set<number>();
    let applied = 0;

    for (const suggestion of [...suggestions].sort((a, b) => b.insertOffset - a.insertOffset)) {
        if (usedOffsets.has(suggestion.insertOffset)) {
            continue;
        }
        if (suggestion.insertOffset < 0 || suggestion.insertOffset > text.length) {
            continue;
        }

        const identifier = suggestion.suggestedId.trim();
        if (!identifier) {
            continue;
        }

        usedOffsets.add(suggestion.insertOffset);
        const insertion = planInsertion(
            text,
            suggestion.insertOffset,
            suggestion.attributeName,
            identifier
        );
        edit.insert(uri, document.positionAt(insertion.offset), insertion.text);
        applied += 1;
    }

    if (applied === 0) {
        return 0;
    }

    const success = await vscode.workspace.applyEdit(edit);
    if (!success) {
        throw new Error('VS Code rejected the edit. The file may be read-only.');
    }

    return applied;
}
