/**
 * Normalise the `idgen.exportDirectory` setting into a relative folder name.
 *
 * Accepts values such as `.idgen`, `./.idgen`, `locators/` or `qa\\locators`
 * and returns `idgen`, `.idgen`, `locators` and `qa/locators` respectively.
 * A leading dot is preserved: `.idgen` is a valid (hidden) folder name.
 */
export function normalizeExportDirectory(value: string | undefined): string {
    const raw = (value ?? '').trim();

    const withoutLeadingDotSlash = raw.replace(/^(?:\.\/)+/, '');
    const withoutTrailingSlashes = withoutLeadingDotSlash.replace(/[\\/]+$/, '');
    const withForwardSlashes = withoutTrailingSlashes.replace(/\\/g, '/');
    const withoutLeadingSlashes = withForwardSlashes.replace(/^\/+/, '');

    // Collapse `//`, drop `.` and `..` segments so the export can never escape
    // the workspace folder.
    const segments = withoutLeadingSlashes
        .split('/')
        .filter(segment => segment !== '' && segment !== '.' && segment !== '..');

    return segments.length === 0 ? '.idgen' : segments.join('/');
}
