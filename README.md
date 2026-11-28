# React & HTML ID Generator for VS Code

Generate stable `id` / `data-testid` locators for React (JSX/TSX) and HTML elements — one file or an entire workspace — so automation engineers stop hand-writing brittle selectors.

[![CI](https://github.com/ManikandanK-QA/vscode-react-html-id-generator/actions/workflows/ci.yml/badge.svg)](https://github.com/ManikandanK-QA/vscode-react-html-id-generator/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

## Why

Locators are the slowest part of writing UI automation. Hand-written CSS/XPath selectors break on every refactor, and asking developers to add `data-testid` attributes one by one does not scale.

This extension reads the source, works out a readable identifier from the element's own signals, and inserts it in a single undoable edit. It can also hand you the finished locator list as JSON, CSV or a Playwright page object.

## Features

- **Readable ids** derived from visible text, `aria-label`, `name`, `placeholder`, `title`, `alt`, `href` and meaningful class names.
- **React and HTML** — `.jsx`, `.tsx`, `.html`, `.htm`.
- **`data-testid` or `id`** — configurable, with an optional prefix.
- **Project-wide uniqueness** — duplicates are suffixed `-one`, `-two`, … so nothing collides.
- **Review panel** — inspect every suggestion, edit any id, apply only what you want.
- **One undo step** — all insertions are applied as a single `WorkspaceEdit`.
- **Locator export** — dump the whole workspace to `locators.json` and `locators.csv`.
- **Playwright page object** — generate a typed `Locators` class from the same data.
- **Safe by default** — skips elements that already have a locator, hidden elements, document metadata and bare layout containers.

## Install

### From source

```bash
git clone https://github.com/ManikandanK-QA/vscode-react-html-id-generator.git
cd vscode-react-html-id-generator
npm install
npm run compile
```

Then press **F5** in VS Code to launch an Extension Development Host, or package it:

```bash
npx @vscode/vsce package
code --install-extension react-html-id-generator-1.1.0.vsix
```

## Usage

Open the Command Palette (`Cmd/Ctrl+Shift+P`) and run:

| Command | Description |
| --- | --- |
| `ID Generator: Add Locators to Current React File` | Process the active `.jsx` / `.tsx` file |
| `ID Generator: Add Locators to Current HTML File` | Process the active `.html` / `.htm` file |
| `ID Generator: Add Locators to All React Files` | Process every React file in the workspace |
| `ID Generator: Add Locators to All HTML Files` | Process every HTML file in the workspace |
| `ID Generator: Open Locator Review Panel` | Preview, edit and selectively apply suggestions |
| `ID Generator: Export Locators (JSON + CSV)` | Write the full locator inventory to disk |
| `ID Generator: Generate Playwright Page Object` | Write a typed `Locators` class |

The two "current file" commands also appear in the editor context menu and on these shortcuts:

| Shortcut (macOS) | Shortcut (Windows/Linux) |
| --- | --- |
| `Cmd+Alt+Shift+R` | `Ctrl+Alt+Shift+R` |
| `Cmd+Alt+Shift+H` | `Ctrl+Alt+Shift+H` |

> Workspace-wide commands ask for confirmation and save the files they change.

## Settings

| Setting | Default | Description |
| --- | --- | --- |
| `idgen.useDataTestId` | `true` | Insert `data-testid` instead of `id`. |
| `idgen.idPrefix` | `""` | Prefix every generated locator, e.g. `test-`. |
| `idgen.maxIdLength` | `60` | Maximum length (20–120). Long ids are trimmed on a word boundary. |
| `idgen.skipCustomComponents` | `false` | Skip PascalCase React components such as `<SubmitButton />`. |
| `idgen.exportDirectory` | `".idgen"` | Folder, relative to the workspace root, for exported files. |

Example `.vscode/settings.json`:

```json
{
  "idgen.useDataTestId": true,
  "idgen.idPrefix": "test-",
  "idgen.maxIdLength": 50,
  "idgen.exportDirectory": ".idgen"
}
```

## How ids are chosen

The strongest signal wins, and weaker signals are only appended when they add something new:

1. Visible text (static only — dynamic JSX expressions are ignored)
2. `aria-label`
3. `name`
4. `placeholder`
5. `title`
6. `alt`
7. `htmlFor` (label target)
8. `type`
9. `href` (links)
10. Meaningful class name (utility classes such as `p-4`, `flex`, `btn-primary` are filtered out)
11. Tag name

Repeated segments are removed, so `<input type="email" placeholder="Enter email">` becomes `input-enter-email`, not `input-email-enter-email`.

### Before

```jsx
<form className="p-4 login-form">
  <h1>Sign in</h1>
  <label htmlFor="email">Email</label>
  <input id="email" type="email" placeholder="you@example.com" />
  <button type="submit" className="btn btn-primary">
    {loading ? 'Signing in…' : 'Sign in'}
  </button>
  <a href="/forgot-password">Forgot password?</a>
</form>
```

### After

```jsx
<form className="p-4 login-form" data-testid="form-login">
  <h1 data-testid="h1-sign-in">Sign in</h1>
  <label htmlFor="email" data-testid="label-email">Email</label>
  <input id="email" type="email" placeholder="you@example.com" />
  <button type="submit" className="btn btn-primary" data-testid="button-submit">
    {loading ? 'Signing in…' : 'Sign in'}
  </button>
  <a href="/forgot-password" data-testid="a-forgot-password">Forgot password?</a>
</form>
```

The already-identified `<input>` is left alone.

Runnable before/after files live in [`examples/`](examples) and are regenerated from the real engine with `npm run build:examples`.

## Review panel

`ID Generator: Open Locator Review Panel` scans the workspace and shows every suggestion grouped by file. You can:

- filter by tag, id or path,
- edit any id inline,
- select or deselect individual suggestions,
- open the source file by clicking its path,
- apply everything in one step.

If a file changes after scanning, the panel refuses to apply stale offsets and asks you to rescan.

## Exporting locators

`ID Generator: Export Locators (JSON + CSV)` writes two files to `idgen.exportDirectory`:

```json
{
  "generatedAt": "2026-11-27T12:00:00.000Z",
  "count": 3,
  "files": [
    {
      "file": "src/LoginForm.tsx",
      "locators": [
        {
          "tagName": "button",
          "attribute": "data-testid",
          "value": "button-sign-in",
          "path": "form > button",
          "line": 38,
          "column": 13,
          "source": "suggested"
        }
      ]
    }
  ]
}
```

`source` is `existing` when the attribute was already in the file and `suggested` when it would be added — so the export doubles as an audit of which elements are still unprotected.

`ID Generator: Generate Playwright Page Object` turns the same inventory into a compilable class:

```ts
import { type Locator, type Page } from '@playwright/test';

export class Locators {
    constructor(private readonly page: Page) {}

    /** src/LoginForm.tsx:38 — <button> */
    get buttonSignIn(): Locator {
        return this.page.getByTestId("button-sign-in");
    }
}
```

Property names are camelCased and de-duplicated, so the file always compiles.

## Development

```bash
npm install
npm run compile        # tsc -> dist/
npm run watch          # incremental build
npm run check          # type-check only
npm run test:unit      # compile + 46 unit tests
npm run test:e2e       # run the extension inside a real VS Code
npm run build:examples # regenerate examples/*.expected.*
```

`npm test` runs the unit tests.

The unit tests cover the id factory, both scanners, insertion formatting, locator export and export-path handling — including self-closing tags, multi-line opening tags, attributes containing `>`, duplicate siblings and existing locators.

The end-to-end suite downloads VS Code once and verifies inside a real extension host that the commands are registered, a locator is inserted into a React file, `idgen.idPrefix` is honoured, `locators.json` is written, and the review panel opens.

## Project structure

```
src/
├── extension.ts            # activate()
├── commands.ts             # command implementations
├── core/
│   ├── types.ts            # shared data structures
│   ├── idFactory.ts        # id generation + filtering (no vscode dependency)
│   ├── jsxScanner.ts       # ts-morph based JSX/TSX scanner
│   ├── htmlScanner.ts      # htmlparser2 based HTML scanner
│   ├── scanner.ts          # orchestration + settings
│   ├── edits.ts            # pure insertion formatting
│   ├── apply.ts            # single WorkspaceEdit application
│   ├── locatorExport.ts    # JSON / CSV / Playwright output
│   └── exportPaths.ts      # export folder normalisation
└── webview/
    └── panel.ts            # review panel
examples/                   # before/after fixtures generated by the engine
scripts/                    # example generator
test/                       # node:test unit tests
test/e2e/                   # extension-host tests
```

## Limitations

- Ids are generated from static information only; runtime values are ignored.
- Custom components receive an attribute on the component tag; the component must forward it (e.g. `{...rest}`) for it to reach the DOM. Use `skipCustomComponents` if that is not the case.
- Very large workspaces are scanned with a progress indicator; cancelling keeps the files already processed.

## License

MIT © Manikandan Kandasamy
