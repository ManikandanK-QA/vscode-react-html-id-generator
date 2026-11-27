import * as vscode from 'vscode';
import { applySuggestions } from '../core/apply';
import { detectKind, globFor, readOptions, scanText } from '../core/scanner';
import { DocumentKind, IdSuggestion, ScannedFile } from '../core/types';

interface ApplyFilePayload {
    filePath: string;
    version: number;
    items: Array<{
        insertOffset: number;
        suggestedId: string;
        attributeName: 'id' | 'data-testid';
    }>;
}

interface ApplyMessage {
    type: 'apply';
    files: ApplyFilePayload[];
}

export class IdGeneratorPanel {
    private static instance: IdGeneratorPanel | undefined;

    private readonly cache = new Map<string, ScannedFile>();
    private readonly disposables: vscode.Disposable[] = [];

    private constructor(
        private readonly panel: vscode.WebviewPanel,
        private readonly context: vscode.ExtensionContext
    ) {
        this.panel.webview.html = this.renderHtml();
        this.panel.webview.onDidReceiveMessage(
            message => void this.onMessage(message),
            undefined,
            this.disposables
        );
        this.panel.onDidDispose(() => this.dispose(), undefined, this.disposables);
    }

    public static show(context: vscode.ExtensionContext): void {
        if (IdGeneratorPanel.instance) {
            IdGeneratorPanel.instance.panel.reveal();
            void IdGeneratorPanel.instance.refresh();
            return;
        }

        const panel = vscode.window.createWebviewPanel(
            'idgen.suggestions',
            'React & HTML ID Generator',
            vscode.ViewColumn.Active,
            {
                enableScripts: true,
                retainContextWhenHidden: true,
                localResourceRoots: [],
            }
        );

        IdGeneratorPanel.instance = new IdGeneratorPanel(panel, context);
        void IdGeneratorPanel.instance.refresh();
    }

    private dispose(): void {
        IdGeneratorPanel.instance = undefined;
        while (this.disposables.length > 0) {
            this.disposables.pop()?.dispose();
        }
    }

    private async onMessage(message: any): Promise<void> {
        switch (message?.type) {
            case 'ready':
            case 'refresh':
                await this.refresh();
                break;
            case 'apply':
                await this.handleApply(message as ApplyMessage);
                break;
            case 'open':
                await this.revealFile(message.filePath, message.line);
                break;
            default:
                break;
        }
    }

    private async revealFile(filePath: string, line?: number): Promise<void> {
        const document = await vscode.workspace.openTextDocument(vscode.Uri.file(filePath));
        const editor = await vscode.window.showTextDocument(document, { preview: true });
        if (typeof line === 'number' && line > 0) {
            const position = new vscode.Position(line - 1, 0);
            editor.selection = new vscode.Selection(position, position);
            editor.revealRange(new vscode.Range(position, position), vscode.TextEditorRevealType.InCenter);
        }
    }

    private async handleApply(message: ApplyMessage): Promise<void> {
        if (!Array.isArray(message.files) || message.files.length === 0) {
            return;
        }

        const options = readOptions();
        let applied = 0;
        const failures: string[] = [];

        for (const file of message.files) {
            const cached = this.cache.get(file.filePath);
            if (!cached) {
                continue;
            }

            const allowedOffsets = new Set(cached.suggestions.map(item => item.insertOffset));
            const suggestions: IdSuggestion[] = file.items
                .filter(item => allowedOffsets.has(item.insertOffset))
                .map(item => {
                    const original = cached.suggestions.find(candidate => candidate.insertOffset === item.insertOffset)!;
                    return {
                        ...original,
                        suggestedId: String(item.suggestedId || original.suggestedId),
                        attributeName: item.attributeName === 'id' ? 'id' : options.attributeName,
                    };
                });

            try {
                const count = await applySuggestions(vscode.Uri.file(file.filePath), suggestions, cached.version);
                applied += count;
                const document = await vscode.workspace.openTextDocument(vscode.Uri.file(file.filePath));
                await document.save();
            } catch (error) {
                failures.push(`${vscode.workspace.asRelativePath(file.filePath)}: ${(error as Error).message}`);
            }
        }

        this.panel.webview.postMessage({
            type: 'status',
            message: failures.length
                ? `Applied ${applied} locator(s). ${failures.length} file(s) failed: ${failures.join('; ')}`
                : `Applied ${applied} locator(s).`,
            tone: failures.length ? 'warn' : 'ok',
        });

        await this.refresh();
    }

    private async refresh(): Promise<void> {
        this.cache.clear();

        const uris = await vscode.workspace.findFiles(
            '**/*.{jsx,tsx,html,htm}',
            '**/{node_modules,dist,out,build,.git}/**'
        );

        if (uris.length === 0) {
            this.postData();
            return;
        }

        const options = readOptions();
        const taken = new Set<string>();

        await vscode.window.withProgress(
            {
                location: vscode.ProgressLocation.Notification,
                title: 'ID Generator: scanning workspace',
                cancellable: true,
            },
            async (progress, token) => {
                for (let index = 0; index < uris.length; index += 1) {
                    if (token.isCancellationRequested) {
                        break;
                    }

                    const uri = uris[index];
                    progress.report({
                        increment: 100 / uris.length,
                        message: vscode.workspace.asRelativePath(uri, false),
                    });

                    const kind = detectKind(uri.fsPath);
                    if (!kind) {
                        continue;
                    }

                    try {
                        const document = await vscode.workspace.openTextDocument(uri);
                        const suggestions = scanText(document.fileName, document.getText(), kind, taken, options);
                        this.cache.set(uri.fsPath, {
                            filePath: uri.fsPath,
                            version: document.version,
                            kind,
                            suggestions,
                        });
                    } catch {
                        /* unreadable file: skip it */
                    }
                }
            }
        );

        this.postData();
    }

    private postData(): void {
        const files = [...this.cache.values()]
            .filter(file => file.suggestions.length > 0)
            .map(file => ({
                filePath: file.filePath,
                displayPath: vscode.workspace.asRelativePath(file.filePath, false),
                kind: file.kind,
                version: file.version,
                suggestions: file.suggestions,
            }))
            .sort((a, b) => a.displayPath.localeCompare(b.displayPath));

        this.panel.webview.postMessage({ type: 'data', files });
    }

    private renderHtml(): string {
        const nonce = Array.from({ length: 32 }, () =>
            'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'.charAt(
                Math.floor(Math.random() * 62)
            )
        ).join('');

        return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'nonce-${nonce}';">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>React & HTML ID Generator</title>
<style>
    :root { color-scheme: light dark; }
    body {
        font-family: var(--vscode-font-family);
        font-size: var(--vscode-font-size);
        color: var(--vscode-foreground);
        background: var(--vscode-editor-background);
        margin: 0;
        padding: 16px 20px 80px;
    }
    h1 { font-size: 1.15rem; margin: 0 0 4px; font-weight: 600; }
    .subtitle { margin: 0 0 16px; opacity: .75; font-size: .85rem; }
    .toolbar {
        display: flex; flex-wrap: wrap; gap: 8px; align-items: center;
        position: sticky; top: 0; z-index: 5; padding: 8px 0 12px;
        background: var(--vscode-editor-background);
    }
    button {
        font-family: inherit; font-size: .85rem; cursor: pointer;
        color: var(--vscode-button-foreground); background: var(--vscode-button-background);
        border: none; border-radius: 2px; padding: 5px 12px;
    }
    button:hover { background: var(--vscode-button-hoverBackground); }
    button.secondary {
        color: var(--vscode-button-secondaryForeground);
        background: var(--vscode-button-secondaryBackground);
    }
    button.secondary:hover { background: var(--vscode-button-secondaryHoverBackground); }
    input[type="search"], input.id-input {
        font-family: var(--vscode-editor-font-family);
        color: var(--vscode-input-foreground); background: var(--vscode-input-background);
        border: 1px solid var(--vscode-input-border, transparent);
        border-radius: 2px; padding: 4px 6px; font-size: .82rem;
    }
    input[type="search"] { min-width: 220px; }
    input.id-input { width: 100%; box-sizing: border-box; }
    .summary { margin-left: auto; font-size: .82rem; opacity: .8; }
    .file { margin: 18px 0; border: 1px solid var(--vscode-panel-border); border-radius: 4px; overflow: hidden; }
    .file-header {
        display: flex; align-items: baseline; gap: 8px;
        padding: 8px 12px; background: var(--vscode-editorWidget-background);
    }
    .file-header .path { font-weight: 600; font-size: .85rem; cursor: pointer; }
    .file-header .path:hover { text-decoration: underline; }
    .badge { font-size: .7rem; text-transform: uppercase; opacity: .65; letter-spacing: .04em; }
    table { width: 100%; border-collapse: collapse; }
    th, td { text-align: left; padding: 6px 10px; font-size: .8rem; vertical-align: middle; }
    th {
        font-weight: 500; opacity: .65; font-size: .72rem; text-transform: uppercase;
        border-bottom: 1px solid var(--vscode-panel-border);
    }
    tr:not(:last-child) td { border-bottom: 1px solid var(--vscode-panel-border); }
    td.tag { font-family: var(--vscode-editor-font-family); white-space: nowrap; }
    td.reason { opacity: .7; white-space: nowrap; }
    td.path { opacity: .55; font-size: .72rem; max-width: 260px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    td.id { min-width: 220px; }
    .empty { padding: 40px 12px; text-align: center; opacity: .7; }
    .status { position: fixed; bottom: 0; left: 0; right: 0; padding: 8px 20px; font-size: .8rem;
        background: var(--vscode-editorWidget-background); border-top: 1px solid var(--vscode-panel-border); }
    .status.ok { color: var(--vscode-testing-iconPassed, #3fb950); }
    .status.warn { color: var(--vscode-errorForeground, #f85149); }
    .hidden { display: none; }
</style>
</head>
<body>
    <h1>React & HTML ID Generator</h1>
    <p class="subtitle">Review the generated locators, edit any id, then apply them in one undoable step.</p>

    <div class="toolbar">
        <button id="apply">Apply selected</button>
        <button id="refresh" class="secondary">Rescan</button>
        <button id="select-all" class="secondary">Select all</button>
        <button id="select-none" class="secondary">Select none</button>
        <input id="search" type="search" placeholder="Filter by tag, id or path">
        <span id="summary" class="summary"></span>
    </div>

    <div id="list"></div>
    <div id="status" class="status">Scanning workspace…</div>

<script nonce="${nonce}">
(function () {
    var vscode = acquireVsCodeApi();
    var files = [];
    var rows = [];
    var statusEl = document.getElementById('status');
    var listEl = document.getElementById('list');
    var summaryEl = document.getElementById('summary');
    var searchEl = document.getElementById('search');

    function setStatus(text, tone) {
        statusEl.textContent = text;
        statusEl.className = 'status' + (tone ? ' ' + tone : '');
    }

    function matches(entry, term) {
        if (!term) return true;
        var haystack = (entry.suggestion.tagName + ' ' +
            entry.suggestion.suggestedId + ' ' +
            entry.suggestion.path).toLowerCase();
        return haystack.indexOf(term) !== -1;
    }

    function updateSummary() {
        var visible = rows.filter(function (entry) { return !entry.row.classList.contains('hidden'); });
        var selected = rows.filter(function (entry) { return entry.checkbox.checked; });
        summaryEl.textContent = visible.length + ' of ' + rows.length + ' locators · ' + selected.length + ' selected';
    }

    function makeCell(text, className, title) {
        var cell = document.createElement('td');
        cell.textContent = text;
        if (className) cell.className = className;
        if (title) cell.title = title;
        return cell;
    }

    function render() {
        listEl.innerHTML = '';
        rows = [];

        if (files.length === 0) {
            var empty = document.createElement('div');
            empty.className = 'empty';
            empty.textContent = 'Every supported element already has an id. Nothing to suggest.';
            listEl.appendChild(empty);
            summaryEl.textContent = '';
            setStatus('Scan complete — no suggestions.', 'ok');
            return;
        }

        var total = 0;

        files.forEach(function (file) {
            var wrapper = document.createElement('div');
            wrapper.className = 'file';

            var header = document.createElement('div');
            header.className = 'file-header';

            var pathEl = document.createElement('span');
            pathEl.className = 'path';
            pathEl.textContent = file.displayPath;
            pathEl.title = 'Open ' + file.filePath;
            pathEl.addEventListener('click', function () {
                vscode.postMessage({ type: 'open', filePath: file.filePath });
            });

            var badge = document.createElement('span');
            badge.className = 'badge';
            badge.textContent = file.kind + ' · ' + file.suggestions.length;

            header.appendChild(pathEl);
            header.appendChild(badge);

            var table = document.createElement('table');
            var thead = document.createElement('thead');
            var headRow = document.createElement('tr');
            ['', 'Tag', 'Suggested id', 'Source', 'Path'].forEach(function (label) {
                var th = document.createElement('th');
                th.textContent = label;
                headRow.appendChild(th);
            });
            thead.appendChild(headRow);
            table.appendChild(thead);

            var tbody = document.createElement('tbody');

            file.suggestions.forEach(function (suggestion) {
                var row = document.createElement('tr');

                var selectCell = document.createElement('td');
                var checkbox = document.createElement('input');
                checkbox.type = 'checkbox';
                checkbox.checked = true;
                selectCell.appendChild(checkbox);

                var idCell = document.createElement('td');
                idCell.className = 'id';
                var input = document.createElement('input');
                input.type = 'text';
                input.className = 'id-input';
                input.value = suggestion.suggestedId;
                idCell.appendChild(input);

                row.appendChild(selectCell);
                row.appendChild(makeCell(suggestion.tagName, 'tag'));
                row.appendChild(idCell);
                row.appendChild(makeCell(suggestion.reason, 'reason'));
                row.appendChild(makeCell(suggestion.path, 'path', suggestion.path + ' · line ' + suggestion.line));

                tbody.appendChild(row);

                var entry = {
                    file: file,
                    suggestion: suggestion,
                    row: row,
                    checkbox: checkbox,
                    input: input
                };
                rows.push(entry);
                total += 1;
            });

            table.appendChild(tbody);
            wrapper.appendChild(header);
            wrapper.appendChild(table);
            listEl.appendChild(wrapper);
        });

        applyFilter();
        setStatus('Found ' + total + ' locator suggestion(s).', 'ok');
    }

    function applyFilter() {
        var term = searchEl.value.trim().toLowerCase();
        rows.forEach(function (entry) {
            entry.row.classList.toggle('hidden', !matches(entry, term));
        });
        updateSummary();
    }

    function collectSelection() {
        var groups = {};

        rows.forEach(function (entry) {
            if (!entry.checkbox.checked) return;
            var value = entry.input.value.trim();
            if (!value) return;

            var key = entry.file.filePath;
            if (!groups[key]) {
                groups[key] = { filePath: key, version: entry.file.version, items: [] };
            }
            groups[key].items.push({
                insertOffset: entry.suggestion.insertOffset,
                suggestedId: value,
                attributeName: entry.suggestion.attributeName
            });
        });

        return Object.keys(groups).map(function (key) { return groups[key]; });
    }

    document.getElementById('apply').addEventListener('click', function () {
        var selection = collectSelection();
        if (selection.length === 0) {
            setStatus('Select at least one locator to apply.', 'warn');
            return;
        }
        setStatus('Applying…');
        vscode.postMessage({ type: 'apply', files: selection });
    });

    document.getElementById('refresh').addEventListener('click', function () {
        setStatus('Scanning workspace…');
        vscode.postMessage({ type: 'refresh' });
    });

    document.getElementById('select-all').addEventListener('click', function () {
        rows.forEach(function (entry) { entry.checkbox.checked = true; });
        updateSummary();
    });

    document.getElementById('select-none').addEventListener('click', function () {
        rows.forEach(function (entry) { entry.checkbox.checked = false; });
        updateSummary();
    });

    searchEl.addEventListener('input', applyFilter);

    window.addEventListener('message', function (event) {
        var message = event.data;
        if (message.type === 'data') {
            files = message.files || [];
            render();
        } else if (message.type === 'status') {
            setStatus(message.message, message.tone);
        }
    });

    vscode.postMessage({ type: 'ready' });
}());
</script>
</body>
</html>`;
    }
}
