const test = require('node:test');
const assert = require('node:assert/strict');

const { scanJsx } = require('../dist/core/jsxScanner');
const { scanHtml, findOpeningTagEnd } = require('../dist/core/htmlScanner');
const { buildSuggestions } = require('../dist/core/idFactory');
const { planInsertion } = require('../dist/core/edits');

const OPTIONS = {
    attributeName: 'data-testid',
    prefix: '',
    maxLength: 60,
    skipCustomComponents: false,
};

/** Apply suggestions to a string exactly like the extension does. */
function apply(text, suggestions) {
    return [...suggestions]
        .sort((a, b) => b.insertOffset - a.insertOffset)
        .reduce((result, suggestion) => {
            const insertion = planInsertion(
                result,
                suggestion.insertOffset,
                suggestion.attributeName,
                suggestion.suggestedId
            );
            return result.slice(0, insertion.offset) + insertion.text + result.slice(insertion.offset);
        }, text);
}

function suggest(elements) {
    return buildSuggestions(elements, OPTIONS);
}

// --- JSX ------------------------------------------------------------------

test('jsx: inserts before the closing angle bracket', () => {
    const source = '<button className="btn">Save</button>';
    const result = apply(source, suggest(scanJsx('a.tsx', source)));
    assert.equal(result, '<button className="btn" data-testid="button-save">Save</button>');
});

test('jsx: inserts before the self-closing slash', () => {
    const source = '<input type="text" />';
    const result = apply(source, suggest(scanJsx('a.tsx', source)));
    assert.equal(result, '<input type="text" data-testid="input-text"/>');
});

test('jsx: handles self-closing tags without a space', () => {
    const source = '<input/>';
    const result = apply(source, suggest(scanJsx('a.tsx', source)));
    assert.equal(result, '<input data-testid="input"/>');
});

test('jsx: handles multi-line opening tags', () => {
    const source = ['<button', '  className="p-4 submit"', '>', '  Save', '</button>'].join('\n');
    const result = apply(source, suggest(scanJsx('a.tsx', source)));
    assert.equal(
        result,
        ['<button', '  className="p-4 submit"', '  data-testid="button-save"', '>', '  Save', '</button>'].join('\n')
    );
});

test('jsx: skips elements that already have an id or data-testid', () => {
    const source = '<div><button id="a">A</button><input data-testid="b" /></div>';
    assert.equal(suggest(scanJsx('a.tsx', source)).length, 0);
});

test('jsx: skips dynamic text but still generates an id', () => {
    const source = '<button>{label}</button>';
    const result = suggest(scanJsx('a.tsx', source));
    assert.equal(result.length, 1);
    assert.equal(result[0].suggestedId, 'button');
});

test('jsx: can skip custom components', () => {
    const source = '<SubmitButton />';
    assert.equal(scanJsx('a.tsx', source)[0].isCustomComponent, true);
    assert.equal(
        buildSuggestions(scanJsx('a.tsx', source), { ...OPTIONS, skipCustomComponents: true }).length,
        0
    );
});

test('jsx: nested elements get distinct, non-overlapping offsets', () => {
    const source = '<div><button>Save</button><span>Hi</span></div>';
    const suggestions = suggest(scanJsx('a.tsx', source));
    const offsets = suggestions.map(item => item.insertOffset);
    assert.equal(new Set(offsets).size, offsets.length);

    const result = apply(source, suggestions);
    assert.equal(
        result,
        '<div><button data-testid="button-save">Save</button><span data-testid="span-hi">Hi</span></div>'
    );
});

test('jsx: skips bare layout containers but keeps ones with a class', () => {
    const bare = '<div><span>Hi</span></div>';
    assert.deepEqual(suggest(scanJsx('a.tsx', bare)).map(item => item.tagName), ['span']);

    const styled = '<div className="user-card">Card</div>';
    assert.deepEqual(suggest(scanJsx('a.tsx', styled)).map(item => item.tagName), ['div']);
});

test('jsx: reports line and column', () => {
    const source = '<div>\n  <button>Save</button>\n</div>';
    const button = scanJsx('a.tsx', source).find(element => element.tagName === 'button');
    assert.equal(button.line, 2);
    assert.equal(button.column, 3);
});

// --- HTML -----------------------------------------------------------------

test('html: inserts before the closing angle bracket', () => {
    const source = '<button class="btn">Save</button>';
    const result = apply(source, suggest(scanHtml('a.html', source)));
    assert.equal(result, '<button class="btn" data-testid="button-save">Save</button>');
});

test('html: inserts before the self-closing slash', () => {
    const source = '<img src="a.png" alt="Logo" />';
    const result = apply(source, suggest(scanHtml('a.html', source)));
    assert.equal(result, '<img src="a.png" alt="Logo" data-testid="img-logo"/>');
});

test('html: handles void elements without a slash', () => {
    const source = '<input name="q">';
    const result = apply(source, suggest(scanHtml('a.html', source)));
    assert.equal(result, '<input name="q" data-testid="input-q">');
});

test('html: finds the opening tag end with ">" inside an attribute', () => {
    const source = '<div title="a > b">x</div>';
    const end = findOpeningTagEnd(source, 0);
    assert.equal(source[end], '>');
    assert.equal(end, source.indexOf('">') + 1);

    const result = apply(source, suggest(scanHtml('a.html', source)));
    assert.ok(result.startsWith('<div title="a > b" data-testid="'), result);
    assert.ok(result.endsWith('">x</div>'), result);
});

test('html: identical siblings receive different offsets', () => {
    const source = '<div><button>Save</button><button>Save</button></div>';
    const suggestions = suggest(scanHtml('a.html', source));
    const buttons = suggestions.filter(item => item.tagName === 'button');

    assert.equal(buttons.length, 2);
    assert.notEqual(buttons[0].insertOffset, buttons[1].insertOffset);
    assert.deepEqual(
        buttons.map(item => item.suggestedId),
        ['button-save', 'button-save-one']
    );
});

test('html: skips script, style and existing ids', () => {
    const source =
        '<div id="x"><script>var a = 1;</script><style>.a{}</style><button>Go</button></div>';
    const suggestions = suggest(scanHtml('a.html', source));
    assert.deepEqual(suggestions.map(item => item.tagName), ['button']);
});

test('html: computes line and column', () => {
    const source = '<div>\n  <button>Save</button>\n</div>';
    const button = scanHtml('a.html', source).find(element => element.tagName === 'button');
    assert.equal(button.line, 2);
    assert.equal(button.column, 3);
});

test('html: builds a readable path', () => {
    const source = '<main><section><button>Save</button></section></main>';
    const button = scanHtml('a.html', source).find(element => element.tagName === 'button');
    assert.equal(button.path, 'main > section > button');
});
