import * as vscode from 'vscode';
import { applySuggestions } from './core/apply';
import { normalizeExportDirectory } from './core/exportPaths';
import { scanHtml } from './core/htmlScanner';
import { scanJsx } from './core/jsxScanner';
import {
    buildInventory,
    FileLocators,
    toCsv,
    toJson,
    toPlaywrightPageObject,
} from './core/locatorExport';
import { detectKind, globFor, readOptions, scanDocument } from './core/scanner';
import { DocumentKind } from './core/types';
import { IdGeneratorPanel } from './webview/panel';

const LABEL: Record<DocumentKind, string> = {
    react: 'React',
    html: 'HTML',
};

const EXPECTED: Record<DocumentKind, string> = {
    react: '.jsx or .tsx',
    html: '.html or .htm',
};

export function registerCommands(context: vscode.ExtensionContext): void {
    context.subscriptions.push(
        vscode.commands.registerCommand('idgen.addIdsToCurrentReactFile', () => addToActiveFile('react')),
        vscode.commands.registerCommand('idgen.addIdsToCurrentHTMLFile', () => addToActiveFile('html')),
        vscode.commands.registerCommand('idgen.addIdsToAllReactFiles', () => addToAllFiles('react')),
        vscode.commands.registerCommand('idgen.addIdsToAllHTMLFiles', () => addToAllFiles('html')),
        vscode.commands.registerCommand('idgen.openPanel', () => IdGeneratorPanel.show(context)),
        vscode.commands.registerCommand('idgen.exportLocators', () => exportLocators()),
        vscode.commands.registerCommand('idgen.generatePageObject', () => generatePageObject())
    );
}

async function addToActiveFile(kind: DocumentKind): Promise<void> {
    const editor = vscode.window.activeTextEditor;
    if (!editor) {
        void vscode.window.showWarningMessage('ID Generator: open a file first.');
        return;
    }

    const detected = detectKind(editor.document.fileName);
    if (detected !== kind) {
        void vscode.window.showWarningMessage(
            `ID Generator: this command works on ${LABEL[kind]} files (${EXPECTED[kind]}).`
        );
        return;
    }

    const suggestions = scanDocument(editor.document, kind);
    if (suggestions.length === 0) {
        void vscode.window.showInformationMessage(
            `ID Generator: nothing to add — every ${LABEL[kind]} element already has an id.`
        );
        return;
    }

    try {
        const applied = await applySuggestions(editor.document.uri, suggestions);
        void vscode.window.showInformationMessage(
            `ID Generator: added ${applied} locator${applied === 1 ? '' : 's'}. Press ⌘Z / Ctrl+Z to undo.`
        );
    } catch (error) {
        void vscode.window.showErrorMessage(`ID Generator: ${(error as Error).message}`);
    }
}

async function addToAllFiles(kind: DocumentKind): Promise<void> {
    const uris = await vscode.workspace.findFiles(globFor(kind), '**/{node_modules,dist,out,build,.git}/**');

    if (uris.length === 0) {
        void vscode.window.showInformationMessage(`ID Generator: no ${LABEL[kind]} files found in this workspace.`);
        return;
    }

    const confirmation = await vscode.window.showWarningMessage(
        `Add locators to ${uris.length} ${LABEL[kind]} file${uris.length === 1 ? '' : 's'}? Files will be saved.`,
        { modal: true },
        'Add locators'
    );
    if (confirmation !== 'Add locators') {
        return;
    }

    const taken = new Set<string>();
    let applied = 0;
    let changedFiles = 0;
    let failed = 0;

    await vscode.window.withProgress(
        {
            location: vscode.ProgressLocation.Notification,
            title: `ID Generator: adding locators to ${LABEL[kind]} files`,
            cancellable: true,
        },
        async (progress, token) => {
            for (let index = 0; index < uris.length; index += 1) {
                if (token.isCancellationRequested) {
                    break;
                }

                progress.report({
                    increment: 100 / uris.length,
                    message: vscode.workspace.asRelativePath(uris[index], false),
                });

                try {
                    const document = await vscode.workspace.openTextDocument(uris[index]);
                    const suggestions = scanDocument(document, kind, taken);
                    if (suggestions.length === 0) {
                        continue;
                    }

                    const count = await applySuggestions(document.uri, suggestions, document.version);
                    if (count > 0) {
                        applied += count;
                        changedFiles += 1;
                        await document.save();
                    }
                } catch {
                    failed += 1;
                }
            }
        }
    );

    const parts = [`ID Generator: added ${applied} locator${applied === 1 ? '' : 's'} across ${changedFiles} file${changedFiles === 1 ? '' : 's'}.`];
    if (failed > 0) {
        parts.push(`${failed} file${failed === 1 ? '' : 's'} could not be processed.`);
    }
    void vscode.window.showInformationMessage(parts.join(' '));
}

const EXPORT_GLOB = '**/*.{jsx,tsx,html,htm}';
const EXPORT_EXCLUDE = '**/{node_modules,dist,out,build,.git,.idgen}/**';

/** Collect every locator in the workspace, existing and suggested. */
async function collectLocators(): Promise<FileLocators[]> {
    const uris = await vscode.workspace.findFiles(EXPORT_GLOB, EXPORT_EXCLUDE);
    const options = readOptions();
    const files: FileLocators[] = [];

    await vscode.window.withProgress(
        {
            location: vscode.ProgressLocation.Notification,
            title: 'ID Generator: collecting locators',
            cancellable: true,
        },
        async (progress, token) => {
            for (let index = 0; index < uris.length; index += 1) {
                if (token.isCancellationRequested) {
                    break;
                }

                progress.report({
                    increment: 100 / uris.length,
                    message: vscode.workspace.asRelativePath(uris[index], false),
                });

                const uri = uris[index];
                const kind = detectKind(uri.fsPath);
                if (!kind) {
                    continue;
                }

                try {
                    const document = await vscode.workspace.openTextDocument(uri);
                    const text = document.getText();
                    const elements = kind === 'react'
                        ? scanJsx(document.fileName, text)
                        : scanHtml(document.fileName, text);
                    const entries = buildInventory(elements, options);

                    if (entries.length > 0) {
                        files.push({
                            filePath: vscode.workspace.asRelativePath(uri, false),
                            entries,
                        });
                    }
                } catch {
                    /* unreadable file: skip */
                }
            }
        }
    );

    return files.sort((a, b) => a.filePath.localeCompare(b.filePath));
}

function exportDirectory(): vscode.Uri | undefined {
    const folder = vscode.workspace.workspaceFolders?.[0];
    if (!folder) {
        return undefined;
    }

    const configured = vscode.workspace
        .getConfiguration('idgen')
        .get<string>('exportDirectory', '.idgen');

    return vscode.Uri.joinPath(folder.uri, normalizeExportDirectory(configured));
}

async function writeExports(outputs: Array<[string, string]>): Promise<vscode.Uri | undefined> {
    const directory = exportDirectory();
    if (!directory) {
        void vscode.window.showWarningMessage('ID Generator: open a workspace folder first.');
        return undefined;
    }

    await vscode.workspace.fs.createDirectory(directory);
    for (const [name, content] of outputs) {
        await vscode.workspace.fs.writeFile(
            vscode.Uri.joinPath(directory, name),
            Buffer.from(content, 'utf8')
        );
    }

    return directory;
}

async function exportLocators(): Promise<void> {
    const files = await collectLocators();
    if (files.length === 0) {
        void vscode.window.showInformationMessage('ID Generator: no locatable elements found.');
        return;
    }

    const total = files.reduce((count, file) => count + file.entries.length, 0);
    const directory = await writeExports([
        ['locators.json', toJson(files, new Date().toISOString())],
        ['locators.csv', toCsv(files)],
    ]);
    if (!directory) {
        return;
    }

    const choice = await vscode.window.showInformationMessage(
        `ID Generator: exported ${total} locator${total === 1 ? '' : 's'} from ${files.length} file${files.length === 1 ? '' : 's'} to ${vscode.workspace.asRelativePath(directory, false)}.`,
        'Open folder'
    );
    if (choice === 'Open folder') {
        await vscode.commands.executeCommand('revealFileInOS', directory);
    }
}

async function generatePageObject(): Promise<void> {
    const files = await collectLocators();
    if (files.length === 0) {
        void vscode.window.showInformationMessage('ID Generator: no locatable elements found.');
        return;
    }

    const directory = await writeExports([['locators.ts', toPlaywrightPageObject(files)]]);
    if (!directory) {
        return;
    }

    const target = vscode.Uri.joinPath(directory, 'locators.ts');
    const choice = await vscode.window.showInformationMessage(
        'ID Generator: generated a Playwright page object.',
        'Open file'
    );
    if (choice === 'Open file') {
        const document = await vscode.workspace.openTextDocument(target);
        await vscode.window.showTextDocument(document, { preview: true });
    }
}
