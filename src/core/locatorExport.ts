import { buildSuggestions, SKIP_TAGS } from './idFactory';
import { ElementInfo, IdOptions } from './types';

export type LocatorAttribute = 'id' | 'data-testid';

export interface LocatorEntry {
    tagName: string;
    attribute: LocatorAttribute;
    value: string;
    path: string;
    line: number;
    column: number;
    /** `existing` when the attribute is already in the source, `suggested` otherwise. */
    source: 'existing' | 'suggested';
}

export interface FileLocators {
    filePath: string;
    entries: LocatorEntry[];
}

/**
 * Build the full locator inventory for one document.
 *
 * Unlike `buildSuggestions` this also includes elements that already have an
 * `id` or `data-testid`, so the export can be used as a page-object source.
 */
export function buildInventory(elements: ElementInfo[], options: IdOptions): LocatorEntry[] {
    const suggestions = buildSuggestions(elements, options);
    const byOffset = new Map(suggestions.map(suggestion => [suggestion.insertOffset, suggestion]));
    const entries: LocatorEntry[] = [];

    for (const element of elements) {
        const tag = element.tagName.toLowerCase();
        if (SKIP_TAGS.has(tag)) {
            continue;
        }

        const existingId = element.attributes.id;
        const existingTestId = element.attributes['data-testid'];

        if (existingId) {
            entries.push(entryOf(element, 'id', existingId, 'existing'));
            continue;
        }
        if (existingTestId) {
            entries.push(entryOf(element, 'data-testid', existingTestId, 'existing'));
            continue;
        }

        const suggestion = byOffset.get(element.insertOffset);
        if (suggestion) {
            entries.push(entryOf(element, suggestion.attributeName, suggestion.suggestedId, 'suggested'));
        }
    }

    return entries;
}

function entryOf(
    element: ElementInfo,
    attribute: LocatorAttribute,
    value: string,
    source: 'existing' | 'suggested'
): LocatorEntry {
    return {
        tagName: element.tagName,
        attribute,
        value,
        path: element.path,
        line: element.line,
        column: element.column,
        source,
    };
}

function csvField(value: string): string {
    return /[",\n\r]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

/** RFC 4180 compatible CSV, one row per locator. */
export function toCsv(files: FileLocators[]): string {
    const rows = ['file,line,column,tag,attribute,value,path,source'];

    for (const file of files) {
        for (const entry of file.entries) {
            rows.push(
                [
                    csvField(file.filePath),
                    String(entry.line),
                    String(entry.column),
                    csvField(entry.tagName),
                    entry.attribute,
                    csvField(entry.value),
                    csvField(entry.path),
                    entry.source,
                ].join(',')
            );
        }
    }

    return `${rows.join('\n')}\n`;
}

export function toJson(files: FileLocators[], generatedAt: string): string {
    const count = files.reduce((total, file) => total + file.entries.length, 0);

    return `${JSON.stringify(
        {
            generatedAt,
            count,
            files: files.map(file => ({
                file: file.filePath,
                locators: file.entries,
            })),
        },
        null,
        2
    )}\n`;
}

function quote(value: string): string {
    return JSON.stringify(value);
}

/** `form-login` -> `formLogin`, `a-forgot-password` -> `aForgotPassword`. */
export function toPropertyName(value: string): string {
    const parts = value.split(/[^a-zA-Z0-9]+/).filter(Boolean);
    if (parts.length === 0) {
        return 'locator';
    }

    const name =
        parts[0].toLowerCase() +
        parts
            .slice(1)
            .map(part => part.charAt(0).toUpperCase() + part.slice(1).toLowerCase())
            .join('');

    return /^[0-9]/.test(name) ? `locator${name}` : name;
}

/**
 * Generate a Playwright page object exposing one getter per locator.
 * Property names are de-duplicated so the file always compiles.
 */
export function toPlaywrightPageObject(files: FileLocators[], className = 'Locators'): string {
    const used = new Set<string>();
    const lines: string[] = [
        "import { type Locator, type Page } from '@playwright/test';",
        '',
        `export class ${className} {`,
        '    constructor(private readonly page: Page) {}',
        '',
    ];

    for (const file of files) {
        for (const entry of file.entries) {
            let property = toPropertyName(entry.value);
            let suffix = 2;
            while (used.has(property)) {
                property = `${toPropertyName(entry.value)}${suffix}`;
                suffix += 1;
            }
            used.add(property);

            const target =
                entry.attribute === 'data-testid'
                    ? `getByTestId(${quote(entry.value)})`
                    : `locator(${quote(`#${entry.value}`)})`;

            lines.push(`    /** ${file.filePath}:${entry.line} — <${entry.tagName}> */`);
            lines.push(`    get ${property}(): Locator {`);
            lines.push(`        return this.page.${target};`);
            lines.push('    }');
            lines.push('');
        }
    }

    if (used.size === 0) {
        lines.push('    // No locators found in this workspace.');
        lines.push('');
    }

    lines.push('}');
    lines.push('');

    return lines.join('\n');
}
