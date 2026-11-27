const test = require('node:test');
const assert = require('node:assert/strict');

const {
    buildSuggestions,
    generateId,
    pickMeaningfulClass,
    slugify,
} = require('../dist/core/idFactory');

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

test('slugify normalises text', () => {
    assert.equal(slugify('  Save   Changes! '), 'save-changes');
    assert.equal(slugify('Hello_World'), 'hello-world');
    assert.equal(slugify('SubmitButton'), 'submit-button');
    assert.equal(slugify('a'.repeat(80)).length, 40);
});

test('pickMeaningfulClass ignores utility classes', () => {
    assert.equal(pickMeaningfulClass('p-4 text-sm submit-button'), 'submit-button');
    assert.equal(pickMeaningfulClass('p-4 flex hidden'), undefined);
});

test('generateId prefers visible text', () => {
    const result = generateId(element({ text: 'Save changes' }), OPTIONS, new Set());
    assert.equal(result.id, 'button-save-changes');
    assert.equal(result.reason, 'visible text');
});

test('generateId skips dynamic text', () => {
    const result = generateId(element({ text: '{label}' }), OPTIONS, new Set());
    assert.equal(result.id, 'button');
});

test('generateId falls back through attributes', () => {
    const withAria = generateId(element({ attributes: { 'aria-label': 'Close dialog' } }), OPTIONS, new Set());
    assert.equal(withAria.id, 'button-close-dialog');

    const withName = generateId(element({ attributes: { name: 'email' } }), OPTIONS, new Set());
    assert.equal(withName.id, 'button-email');

    const withPlaceholder = generateId(
        element({ tagName: 'input', attributes: { placeholder: 'Enter email' } }),
        OPTIONS,
        new Set()
    );
    assert.equal(withPlaceholder.id, 'input-enter-email');
});

test('generateId uses a meaningful class name', () => {
    const result = generateId(element({ attributes: { className: 'p-2 login-submit' } }), OPTIONS, new Set());
    assert.equal(result.id, 'button-login-submit');
    assert.equal(result.reason, 'class name');
});

test('generateId removes duplicate segments', () => {
    const result = generateId(
        element({ text: 'Submit', attributes: { className: 'submit-button' } }),
        OPTIONS,
        new Set()
    );
    assert.equal(result.id, 'button-submit');
});

test('generateId applies the configured prefix', () => {
    const result = generateId(element({ text: 'Save' }), { ...OPTIONS, prefix: 'test-' }, new Set());
    assert.equal(result.id, 'test-button-save');
});

test('generateId keeps ids unique', () => {
    const taken = new Set();
    const first = generateId(element({ text: 'Save' }), OPTIONS, taken);
    const second = generateId(element({ text: 'Save' }), OPTIONS, taken);
    const third = generateId(element({ text: 'Save' }), OPTIONS, taken);

    assert.equal(first.id, 'button-save');
    assert.equal(second.id, 'button-save-one');
    assert.equal(third.id, 'button-save-two');
});

test('generateId respects maxLength', () => {
    const longText = 'a very long button label that goes on and on and on forever';
    const result = generateId(element({ text: longText }), { ...OPTIONS, maxLength: 30 }, new Set());
    assert.ok(result.id.length <= 30, result.id);
});

test('buildSuggestions skips elements that already have locators', () => {
    const suggestions = buildSuggestions(
        [element({ attributes: { id: 'existing' } }), element({ attributes: { 'data-testid': 'existing' } })],
        OPTIONS
    );
    assert.equal(suggestions.length, 0);
});

test('buildSuggestions skips hidden and presentational elements', () => {
    const suggestions = buildSuggestions(
        [
            element({ attributes: { hidden: 'true' } }),
            element({ attributes: { className: 'hidden' } }),
            element({ tagName: 'br' }),
            element({ text: 'Visible' }),
        ],
        OPTIONS
    );
    assert.equal(suggestions.length, 1);
    assert.equal(suggestions[0].suggestedId, 'button-visible');
});

test('buildSuggestions can skip custom components', () => {
    const custom = element({ tagName: 'SubmitButton', isCustomComponent: true, text: 'Go' });
    assert.equal(buildSuggestions([custom], OPTIONS)[0].suggestedId, 'submit-button-go');
    assert.equal(buildSuggestions([custom], { ...OPTIONS, skipCustomComponents: true }).length, 0);
});

test('buildSuggestions ignores document metadata tags', () => {
    const suggestions = buildSuggestions(
        [
            element({ tagName: 'title', text: 'Shop' }),
            element({ tagName: 'meta', attributes: { name: 'description' } }),
            element({ tagName: 'script', text: 'var x = 1;' }),
            element({ tagName: 'button', text: 'Go' }),
        ],
        OPTIONS
    );
    assert.deepEqual(suggestions.map(item => item.tagName), ['button']);
});

test('buildSuggestions uses the configured attribute name', () => {
    const suggestions = buildSuggestions([element({ text: 'Save' })], {
        ...OPTIONS,
        attributeName: 'id',
    });
    assert.equal(suggestions[0].attributeName, 'id');
});
