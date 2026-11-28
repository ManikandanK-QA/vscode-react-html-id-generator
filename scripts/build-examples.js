// Generates the `*.expected.*` files from the `*.before.*` sources using the
// real scanners and insertion logic, so the examples never drift.
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const { scanJsx } = require(path.join(root, 'dist/core/jsxScanner'));
const { scanHtml } = require(path.join(root, 'dist/core/htmlScanner'));
const { buildSuggestions } = require(path.join(root, 'dist/core/idFactory'));
const { planInsertion } = require(path.join(root, 'dist/core/edits'));

const options = {
    attributeName: 'data-testid',
    prefix: '',
    maxLength: 60,
    skipCustomComponents: false,
};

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

const jobs = [
    ['examples/react-demo/src/LoginForm.tsx', 'examples/react-demo/src/LoginForm.expected.tsx', scanJsx],
    ['examples/html-demo/index.html', 'examples/html-demo/index.expected.html', scanHtml],
];

for (const [input, output, scanner] of jobs) {
    const source = fs.readFileSync(path.join(root, input), 'utf8');
    const suggestions = buildSuggestions(scanner(input, source), options);
    fs.writeFileSync(path.join(root, output), apply(source, suggestions));

    console.log(`${input} -> ${output}`);
    for (const suggestion of suggestions) {
        console.log(`  ${String(suggestion.line).padStart(3)}:${String(suggestion.column).padEnd(3)} ${suggestion.tagName.padEnd(12)} ${suggestion.suggestedId.padEnd(28)} ${suggestion.reason}`);
    }
}
