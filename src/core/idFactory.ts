import { IdOptions, ElementInfo, IdSuggestion } from './types';

/**
 * Class names that carry no meaning for a locator (Tailwind/Bootstrap
 * utilities, layout helpers, state modifiers).
 */
const UTILITY_CLASS_PATTERNS: RegExp[] = [
    /^(p|px|py|pt|pb|pl|pr|m|mx|my|mt|mb|ml|mr)-/,
    /^(w|h|min|max)-/,
    /^(text|font|leading|tracking|bg|border|rounded|shadow|ring|opacity|z)-/,
    /^(flex|grid|gap|space|items|justify|self|order|col|row)(-|$)/,
    /^(block|inline|table|hidden|visible|absolute|relative|fixed|sticky|static)$/,
    /^(sm|md|lg|xl|2xl):/,
    /^(hover|focus|active|disabled|group|peer|dark):/,
    /^(btn|container|wrapper|inner|outer)(-|$)/,
    /^(is|has|js)-/,
];

const DYNAMIC_TEXT = /\{|\$\{/;

/** Tags that are purely presentational and never need a locator. */
export const SKIP_TAGS = new Set([
    'br', 'hr', 'wbr', 'col', 'colgroup', 'area', 'base', 'link',
    'meta', 'param', 'source', 'track', 'embed', 'html', 'head', 'body',
    'title', 'script', 'style', 'noscript', 'template',
]);

const HIDDEN_ATTRIBUTES = ['hidden', 'aria-hidden'];

/** Layout-only containers are skipped unless they carry a useful signal. */
const CONTAINER_TAGS = new Set([
    'div', 'span', 'section', 'article', 'main', 'nav', 'aside', 'header',
    'footer', 'ul', 'ol', 'li', 'dl', 'dt', 'dd', 'table', 'thead', 'tbody',
    'tfoot', 'tr', 'td', 'th', 'figure', 'picture', 'dialog',
]);

const SIGNAL_ATTRIBUTES = [
    'aria-label', 'aria-labelledby', 'name', 'placeholder', 'title', 'alt',
    'htmlFor', 'value', 'type', 'role', 'href', 'src',
];

function hasUsefulSignal(element: ElementInfo): boolean {
    if (element.text && element.text.trim().length > 1) {
        return true;
    }
    if (SIGNAL_ATTRIBUTES.some(attribute => element.attributes[attribute])) {
        return true;
    }
    const className = element.attributes.className || element.attributes.class;
    if (className && pickMeaningfulClass(className)) {
        return true;
    }
    return Object.keys(element.attributes).some(attribute => /^on[A-Z]/.test(attribute));
}

export function slugify(value: string, maxLength = 40): string {
    const slug = (value || '')
        .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
        .replace(/([A-Z]+)([A-Z][a-z])/g, '$1-$2')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/-{2,}/g, '-')
        .replace(/^-+|-+$/g, '');

    return slug.length > maxLength ? slug.slice(0, maxLength).replace(/-+$/, '') : slug;
}

/** Return the first class name that is likely to describe the element. */
export function pickMeaningfulClass(className: string): string | undefined {
    const classes = (className || '').split(/\s+/).filter(Boolean);
    for (const candidate of classes) {
        const lower = candidate.toLowerCase();
        if (UTILITY_CLASS_PATTERNS.some(pattern => pattern.test(lower))) {
            continue;
        }
        if (/^[a-z][a-z0-9-]*$/.test(lower) && lower.length > 2) {
            return lower;
        }
    }
    return undefined;
}

function isHidden(element: ElementInfo): boolean {
    for (const attribute of HIDDEN_ATTRIBUTES) {
        if (element.attributes[attribute] === 'true' || element.attributes[attribute] === '') {
            return true;
        }
    }

    const style = (element.attributes.style || '').toLowerCase().replace(/\s+/g, '');
    if (style.includes('display:none') || style.includes('visibility:hidden')) {
        return true;
    }

    const className = (element.attributes.className || element.attributes.class || '').toLowerCase();
    return /\b(hidden|invisible|sr-only)\b/.test(className);
}

function slugFromHref(href: string): string {
    const withoutProtocol = href.replace(/^[a-z]+:\/\//i, '');
    const withoutQuery = withoutProtocol.split(/[?#]/)[0];
    const segments = withoutQuery.split('/').filter(Boolean);
    const last = segments.length > 1 ? segments[segments.length - 1] : withoutQuery;
    return slugify(last);
}

function dedupeSegments(segments: string[]): string[] {
    const seen = new Set<string>();
    const result: string[] = [];

    for (const segment of segments) {
        for (const part of segment.split('-')) {
            const trimmed = part.trim();
            if (!trimmed || seen.has(trimmed.toLowerCase())) {
                continue;
            }
            seen.add(trimmed.toLowerCase());
            result.push(trimmed);
        }
    }
    return result;
}

function truncate(value: string, maxLength: number): string {
    if (value.length <= maxLength) {
        return value;
    }
    const cut = value.slice(0, maxLength);
    const lastDash = cut.lastIndexOf('-');
    return (lastDash > maxLength * 0.6 ? cut.slice(0, lastDash) : cut).replace(/-+$/, '');
}

const NUMBER_WORDS = [
    'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten',
    'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen',
    'eighteen', 'nineteen', 'twenty',
];

function suffixFor(counter: number): string {
    return counter <= NUMBER_WORDS.length ? NUMBER_WORDS[counter - 1] : String(counter);
}

/**
 * Build a unique, readable identifier for a single element.
 *
 * The strongest available signal wins; weaker signals are only appended when
 * they add new information.
 */
export function generateId(
    element: ElementInfo,
    options: IdOptions,
    taken: Set<string>
): { id: string; reason: string } {
    const tag = slugify(element.tagName) || 'element';
    const parts: string[] = [];
    let reason = 'element type';

    if (element.text && element.text.length > 1 && element.text.length <= 40 && !DYNAMIC_TEXT.test(element.text)) {
        const text = slugify(element.text);
        if (text) {
            parts.push(text);
            reason = 'visible text';
        }
    }

    if (parts.length === 0) {
        const attributePriority: Array<[string, string]> = [
            ['aria-label', 'aria-label'],
            ['name', 'name attribute'],
            ['placeholder', 'placeholder'],
            ['title', 'title attribute'],
            ['alt', 'alt text'],
            ['htmlFor', 'label target'],
            ['type', 'type attribute'],
        ];

        for (const [attribute, label] of attributePriority) {
            const value = element.attributes[attribute];
            if (value && !DYNAMIC_TEXT.test(value)) {
                const slug = slugify(value);
                if (slug) {
                    parts.push(slug);
                    reason = label;
                    break;
                }
            }
        }
    }

    if (parts.length === 0 && element.tagName.toLowerCase() === 'a' && element.attributes.href) {
        const slug = slugFromHref(element.attributes.href);
        if (slug) {
            parts.push(slug);
            reason = 'link target';
        }
    }

    if (parts.length === 0) {
        const className = element.attributes.className || element.attributes.class;
        const meaningful = className ? pickMeaningfulClass(className) : undefined;
        if (meaningful) {
            parts.push(meaningful);
            reason = 'class name';
        }
    }

    const segments = dedupeSegments([tag, ...parts]);
    const base = truncate(
        `${options.prefix}${segments.join('-')}`,
        options.maxLength
    ) || tag;

    let candidate = base;
    let counter = 1;
    while (taken.has(candidate)) {
        candidate = `${truncate(base, options.maxLength - 6)}-${suffixFor(counter)}`;
        counter += 1;
    }
    taken.add(candidate);

    return { id: candidate, reason };
}

/** Convert scanned elements into suggestions, skipping unusable elements. */
export function buildSuggestions(
    elements: ElementInfo[],
    options: IdOptions,
    taken: Set<string> = new Set<string>()
): IdSuggestion[] {
    const suggestions: IdSuggestion[] = [];

    for (const element of elements) {
        const tag = element.tagName.toLowerCase();

        if (SKIP_TAGS.has(tag)) {
            continue;
        }
        if (options.skipCustomComponents && element.isCustomComponent) {
            continue;
        }
        if (element.attributes.id !== undefined || element.attributes['data-testid'] !== undefined) {
            continue;
        }
        if (isHidden(element)) {
            continue;
        }
        if (CONTAINER_TAGS.has(tag) && !hasUsefulSignal(element)) {
            continue;
        }

        const { id, reason } = generateId(element, options, taken);

        suggestions.push({
            tagName: element.tagName,
            suggestedId: id,
            attributeName: options.attributeName,
            insertOffset: element.insertOffset,
            line: element.line,
            column: element.column,
            path: element.path,
            reason,
            selected: true,
        });
    }

    return suggestions;
}
