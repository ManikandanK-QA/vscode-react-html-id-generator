# Changelog

All notable changes to the React & HTML ID Generator for VS Code are documented here.

## [1.0.0] - 2026-11-27

### Added

- `data-testid` / `id` generation for React (`.jsx`, `.tsx`) and HTML (`.html`, `.htm`) files.
- Commands for the current file and for the whole workspace, plus editor context-menu entries and keybindings.
- Locator review panel with inline editing, filtering, selective application and source navigation.
- Settings: `idgen.useDataTestId`, `idgen.idPrefix`, `idgen.maxIdLength`, `idgen.skipCustomComponents`.
- Project-wide uniqueness with `-one`, `-two`, … suffixes.
- 33 unit tests covering id generation, JSX/HTML scanning and insertion formatting.

### Changed

- Ids now prioritise visible text, then accessible/meaningful attributes, then class names, and finally the tag name.
- Utility classes (Tailwind/Bootstrap) are ignored when deriving ids.
- Self-closing and multi-line tags are formatted correctly (`<input ... />`, one attribute per line).
- Custom component tags are kebab-cased (`<SubmitButton />` → `submit-button`).

### Fixed

- Self-closing JSX tags no longer produce invalid markup (`<input / id="…">`).
- Duplicate ids are no longer generated for repeated elements.
- Existing `id` / `data-testid` attributes are detected by attribute name.
- Bare layout containers and document metadata (`<title>`, `<meta>`, `<script>`) are skipped.
