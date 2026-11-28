const assert = require('assert');
const vscode = require('vscode');

const EXTENSION_ID = 'ManikandanK-QA.react-html-id-generator';

const COMMANDS = [
    'idgen.addIdsToCurrentReactFile',
    'idgen.addIdsToCurrentHTMLFile',
    'idgen.addIdsToAllReactFiles',
    'idgen.addIdsToAllHTMLFiles',
    'idgen.openPanel',
    'idgen.exportLocators',
    'idgen.generatePageObject',
];

function workspaceUri(...segments) {
    const folder = vscode.workspace.workspaceFolders[0];
    return vscode.Uri.joinPath(folder.uri, ...segments);
}

async function waitFor(predicate, message, timeoutMs = 15000) {
    const started = Date.now();
    while (Date.now() - started < timeoutMs) {
        if (await predicate()) {
            return;
        }
        await new Promise(resolve => setTimeout(resolve, 150));
    }
    throw new Error(`Timed out waiting for: ${message}`);
}

async function setConfig(key, value) {
    await vscode.workspace.getConfiguration('idgen').update(key, value, vscode.ConfigurationTarget.Workspace);
}

suite('ID Generator extension host', () => {
    suiteSetup(async () => {
        const extension = vscode.extensions.getExtension(EXTENSION_ID);
        assert.ok(extension, `extension ${EXTENSION_ID} was not found`);
        await extension.activate();

        await setConfig('useDataTestId', true);
        await setConfig('idPrefix', '');
        await setConfig('skipCustomComponents', false);
        await setConfig('exportDirectory', '.idgen');
    });

    test('registers every command', async () => {
        const available = await vscode.commands.getCommands(true);
        for (const command of COMMANDS) {
            assert.ok(available.includes(command), `missing command: ${command}`);
        }
    });

    test('adds data-testid attributes to a React file', async () => {
        const uri = workspaceUri('generated.tsx');
        await vscode.workspace.fs.writeFile(
            uri,
            Buffer.from('export function Demo() {\n  return <button>Save</button>;\n}\n')
        );

        const document = await vscode.workspace.openTextDocument(uri);
        await vscode.window.showTextDocument(document);

        // The command awaits a notification, so fire it and poll the document.
        void vscode.commands.executeCommand('idgen.addIdsToCurrentReactFile');

        await waitFor(
            () => document.getText().includes('data-testid="button-save"'),
            'data-testid to be inserted',
        );
    });

    test('respects the idgen.idPrefix setting', async () => {
        await setConfig('idPrefix', 'test-');

        const uri = workspaceUri('prefixed.html');
        await vscode.workspace.fs.writeFile(uri, Buffer.from('<button>Submit</button>\n'));

        const document = await vscode.workspace.openTextDocument(uri);
        await vscode.window.showTextDocument(document);

        void vscode.commands.executeCommand('idgen.addIdsToCurrentHTMLFile');

        await waitFor(
            () => document.getText().includes('data-testid="test-button-submit"'),
            'prefixed data-testid to be inserted',
        );

        await setConfig('idPrefix', '');
    });

    test('exports locators.json for the workspace', async () => {
        void vscode.commands.executeCommand('idgen.exportLocators');

        const target = workspaceUri('.idgen', 'locators.json');
        await waitFor(async () => {
            try {
                await vscode.workspace.fs.stat(target);
                return true;
            } catch {
                return false;
            }
        }, 'locators.json to be written');

        const raw = await vscode.workspace.fs.readFile(target);
        const payload = JSON.parse(Buffer.from(raw).toString('utf8'));

        assert.ok(payload.count > 0, 'expected at least one locator');
        assert.ok(Array.isArray(payload.files), 'expected a files array');
    });

    test('opens the review panel without throwing', async () => {
        await vscode.commands.executeCommand('idgen.openPanel');
        assert.ok(true);
    });
});
