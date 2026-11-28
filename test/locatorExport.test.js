const test = require('node:test');
const assert = require('node:assert/strict');

const {
    buildInventory,
    toCsv,
    toJson,
    toPlaywrightPageObject,
    toPropertyName,
} = require('../dist/core/locatorExport');

const OPTIONS = {
    attributeName: 'data-testid',
    prefix: '',
    maxLength: 60,
    skipCustomComponents: false,
};

function element(overrides) {
    return {
        tagName: 'button',
        attributes: {},
        isCustomComponent: false,
        insertOffset: 0,
        line: 1,
        column: 1,
        path: 'div > button',
        ...overrides,
    };
}

test('buildInventory keeps existing locators and adds suggestions', () => {
    const entries = buildInventory(
        [
            element({ insertOffset: 10, attributes: { id: 'existing-id' }, line: 2 }),
            element({ insertOffset: 20, attributes: { 'data-testid': 'existing-test' }, line: 3 }),
            element({ insertOffset: 30, text: 'Save', line: 4 }),
        ],
        OPTIONS
    );

    assert.deepEqual(
        entries.map(entry => [entry.value, entry.attribute, entry.source]),
        [
            ['existing-id', 'id', 'existing'],
            ['existing-test', 'data-testid', 'existing'],
            ['button-save', 'data-testid', 'suggested'],
        ]
    );
});

test('buildInventory ignores presentational tags', () => {
    const entries = buildInventory(
        [element({ tagName: 'br', insertOffset: 1 }), element({ tagName: 'title', text: 'Shop', insertOffset: 2 })],
        OPTIONS
    );
    assert.equal(entries.length, 0);
});

test('toCsv produces a header and one row per locator', () => {
    const csv = toCsv([
        {
            filePath: 'src/a.tsx',
            entries: [
                {
                    tagName: 'button',
                    attribute: 'data-testid',
                    value: 'button-save',
                    path: 'div > button',
                    line: 4,
                    column: 5,
                    source: 'suggested',
                },
            ],
        },
    ]);

    const lines = csv.trim().split('\n');
    assert.equal(lines[0], 'file,line,column,tag,attribute,value,path,source');
    assert.equal(lines[1], 'src/a.tsx,4,5,button,data-testid,button-save,div > button,suggested');
});

test('toCsv escapes commas and quotes', () => {
    const csv = toCsv([
        {
            filePath: 'a,b.tsx',
            entries: [
                {
                    tagName: 'button',
                    attribute: 'id',
                    value: 'say "hi"',
                    path: 'div, span',
                    line: 1,
                    column: 1,
                    source: 'existing',
                },
            ],
        },
    ]);

    assert.ok(csv.includes('"a,b.tsx"'));
    assert.ok(csv.includes('"say ""hi"""'));
    assert.ok(csv.includes('"div, span"'));
});

test('toJson reports the total count', () => {
    const payload = JSON.parse(
        toJson(
            [
                {
                    filePath: 'a.html',
                    entries: [
                        { tagName: 'a', attribute: 'id', value: 'x', path: 'a', line: 1, column: 1, source: 'existing' },
                    ],
                },
            ],
            '2026-11-27T00:00:00.000Z'
        )
    );

    assert.equal(payload.count, 1);
    assert.equal(payload.generatedAt, '2026-11-27T00:00:00.000Z');
    assert.equal(payload.files[0].file, 'a.html');
});

test('toPropertyName produces valid camelCase identifiers', () => {
    assert.equal(toPropertyName('form-login'), 'formLogin');
    assert.equal(toPropertyName('a-forgot-password'), 'aForgotPassword');
    assert.equal(toPropertyName('123-go'), 'locator123Go');
    assert.equal(toPropertyName('---'), 'locator');
});

test('toPlaywrightPageObject uses getByTestId for data-testid and locator for id', () => {
    const source = toPlaywrightPageObject([
        {
            filePath: 'a.tsx',
            entries: [
                { tagName: 'button', attribute: 'data-testid', value: 'button-save', path: 'b', line: 3, column: 1, source: 'suggested' },
                { tagName: 'input', attribute: 'id', value: 'email', path: 'b', line: 5, column: 1, source: 'existing' },
            ],
        },
    ]);

    assert.ok(source.includes("import { type Locator, type Page } from '@playwright/test';"));
    assert.ok(source.includes('export class Locators {'));
    assert.ok(source.includes('get buttonSave(): Locator {'));
    assert.ok(source.includes("return this.page.getByTestId(\"button-save\");"));
    assert.ok(source.includes('get email(): Locator {'));
    assert.ok(source.includes("return this.page.locator(\"#email\");"));
    assert.ok(source.includes('a.tsx:3'));
});

test('toPlaywrightPageObject de-duplicates property names', () => {
    const source = toPlaywrightPageObject([
        {
            filePath: 'a.tsx',
            entries: [
                { tagName: 'button', attribute: 'data-testid', value: 'save', path: 'b', line: 1, column: 1, source: 'suggested' },
                { tagName: 'button', attribute: 'data-testid', value: 'save', path: 'b', line: 2, column: 1, source: 'suggested' },
            ],
        },
    ]);

    assert.ok(source.includes('get save(): Locator {'));
    assert.ok(source.includes('get save2(): Locator {'));
});
