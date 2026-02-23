# xd-makeFiles — API Reference

Complete API documentation for all four modules.

## Table of Contents

- [index.js — Unified Router](#indexjs)
- [xd-zip — ZIP Archives](#xd-zip)
- [xd-docx — Word Documents](#xd-docx)
- [xd-xls — Excel Spreadsheets](#xd-xls)
- [xd-pdf — PDF from Markdown](#xd-pdf)

---

## index.js

Unified entry point. Re-exports all module APIs and provides a format-routing function.

### Named Exports

All individual module functions are re-exported:

```js
import {
 createZip, generateZip,     // xd-zip
 generateDocx,                // xd-docx
 generateXlsx,                // xd-xls
 generatePdfFromMarkdown      // xd-pdf
} from './index.js';
```

### `makeFile(format, opts)` → `string`

Default export. Routes to the appropriate generator based on format string.

| Param | Type | Required | Description |
|---|---|---|---|
| `format` | `string` | yes* | `'zip'`, `'docx'`, `'xlsx'`, `'pdf'` (or alias) |
| `opts` | `object` | yes | Format-specific options (must include `outputPath`) |

*If `format` is falsy, auto-detected from `opts.outputPath` extension.

#### Format Aliases

| Input | Resolves to |
|---|---|
| `doc` | `docx` |
| `xls` | `xlsx` |
| `excel` | `xlsx` |

#### Options per Format

**`makeFile('docx', opts)`** — same as `generateDocx(opts)`:

```js
makeFile('docx', { outputPath: 'out.docx', title: 'Report', sections: [...] });
```

**`makeFile('xlsx', opts)`** — same as `generateXlsx(opts)`:

```js
makeFile('xlsx', { outputPath: 'out.xlsx', data: [[...], [...]] });
makeFile('xlsx', { outputPath: 'out.xlsx', sheets: [{ name: 'Sheet1', data: [...] }] });
```

**`makeFile('pdf', opts)`** — wraps `generatePdfFromMarkdown`. Accepts `markdown` or `content` as the source text:

| Option | Type | Description |
|---|---|---|
| `outputPath` | `string` | Destination file path |
| `markdown` | `string` | Markdown source (primary) |
| `content` | `string` | Alias for `markdown` |
| `title` | `string` | PDF metadata title |
| `author` | `string` | PDF metadata author |

```js
makeFile('pdf', { outputPath: 'out.pdf', markdown: '# Hello', title: 'Greeting' });
```

**`makeFile('zip', opts)`** — wraps `createZip` + `build`:

| Option | Type | Description |
|---|---|---|
| `outputPath` | `string` | Destination file path |
| `files` | `Array<{name, content}>` | Files to include |

```js
makeFile('zip', {
 outputPath: 'out.zip',
 files: [{ name: 'a.txt', content: 'hello' }, { name: 'b.json', content: '{}' }]
});
```

#### Error Handling

| Condition | Error |
|---|---|
| No format and no outputPath | `format required (zip, docx, xlsx, pdf)` |
| Unknown format string | `Unsupported format: "xyz". Use: zip, docx, xlsx, pdf, doc, xls, excel` |
| ZIP without files array | `files[] required for zip` |
| PDF without markdown/content | `markdown or content required for pdf` |
| Missing outputPath | `outputPath required` |

---

## xd-zip

### `createZip()` → `ZipInstance`

Factory function. Returns a new ZIP builder with empty state.

```js
import { createZip } from './xd-zip/zip.js';
const zip = createZip();
```

**ZipInstance properties:**

| Property | Type | Description |
|---|---|---|
| `files` | `Array` | Collected file entries |
| `useZip64` | `boolean` | Auto-set when thresholds exceeded |
| `totalSize` | `number` | Running byte total |

**ZipInstance methods:**

#### `addFile(name, content)`

| Param | Type | Description |
|---|---|---|
| `name` | `string` | Path within archive (e.g., `'dir/file.txt'`) |
| `content` | `string \| Buffer` | File content. Strings auto-converted to UTF-8 Buffer. |

#### `build()` → `Buffer`

Returns the complete ZIP archive as a single Buffer. Structure: local headers → file data → central directory → EOCD.

### `generateZip(opts)` → `Promise<void>`

| Option | Type | Required | Description |
|---|---|---|---|
| `outputPath` | `string` | yes | Destination file path |
| `files` | `Array<{name, content}>` | yes | Files to include |

---

## xd-docx

### `generateDocx(opts)` → `string`

Generates a `.docx` file and returns the output path.

| Option | Type | Required | Description |
|---|---|---|---|
| `outputPath` | `string` | yes | Destination file path |
| `title` | `string` | no | Document title (rendered as H1) |
| `content` | `string` | no | Body text (split on `\n` into paragraphs) |
| `paragraphs` | `Array<string \| {text}>` | no | Additional paragraph entries |
| `sections` | `Array` | no | Structured content blocks (see below) |

### Section Objects

Each section requires a `type` field:

#### `{ type: 'heading', text, level? }`

| Field | Type | Default | Description |
|---|---|---|---|
| `text` | `string` | — | Heading text |
| `level` | `number` | `1` | 1–6 corresponding to H1–H6 |

#### `{ type: 'text', text, options? }`

| Field | Type | Description |
|---|---|---|
| `text` | `string` | Paragraph text |
| `options.bold` | `boolean` | Bold formatting |
| `options.italic` | `boolean` | Italic formatting |
| `options.underline` | `boolean` | Underline formatting |

All three options can be combined: `{ bold: true, italic: true }` produces bold-italic text.

#### `{ type: 'table', rows }`

| Field | Type | Description |
|---|---|---|
| `rows` | `any[][]` | 2D array. First row = header. Cells are stringified. |

Tables render with single-line borders on all sides and interior gridlines.

#### `{ type: 'list', items, ordered? }`

| Field | Type | Default | Description |
|---|---|---|---|
| `items` | `string[]` | — | List entry texts |
| `ordered` | `boolean` | `false` | `true` → numbered, `false` → bulleted |

#### `{ type: 'image', pngBuffer, width?, height?, title? }`

| Field | Type | Default | Description |
|---|---|---|---|
| `pngBuffer` | `Buffer` | — | Raw PNG image data |
| `width` | `number` | `400` | Width in pixels |
| `height` | `number` | `300` | Height in pixels |
| `title` | `string` | `'Image'` | Alt text / description |

Dimensions are converted to EMU (English Metric Units): `pixels × 9525`.

### Flexible Input Shortcuts

The `sections` normalizer also accepts simplified objects:

```js
// Object with title/header/heading key → auto-split into heading + text
{ title: 'My Section', content: 'Body text here', level: 3 }
// Equivalent to:
[
 { type: 'heading', text: 'My Section', level: 3 },
 { type: 'text', text: 'Body text here' }
]

// Plain string → text section
'Just a paragraph'
// Equivalent to:
{ type: 'text', text: 'Just a paragraph' }

// Object with rows → table
{ title: 'Data', rows: [['A', 'B'], ['1', '2']] }
// Equivalent to:
[
 { type: 'heading', text: 'Data', level: 2 },
 { type: 'table', rows: [['A', 'B'], ['1', '2']] }
]
```

---

## xd-xls

### `generateXlsx(opts)` → `string`

Generates a `.xlsx` file and returns the output path.

| Option | Type | Required | Description |
|---|---|---|---|
| `outputPath` | `string` | yes | Destination file path |
| `data` | `any[][]` | no | Shorthand: 2D array → sheet named "Main" |
| `sheets` | `Array<SheetDef>` | no | Array of sheet definitions |

If both `data` and `sheets` are provided, `data` becomes the first sheet.

### SheetDef

| Field | Type | Description |
|---|---|---|
| `name` | `string` | Sheet tab name (max 31 chars, auto-sanitized) |
| `data` | `any[][]` | 2D array of cell values |

### Cell Value Handling

Cell types are inferred from JavaScript values:

```js
// Numbers
42          // → <v>42</v>
3.14        // → <v>3.14</v>

// Dates
new Date()  // → <v>45712</v> s="1" (Excel serial + date format)

// Booleans
true        // → <v>1</v> t="b"
false       // → <v>0</v> t="b"

// Formulas (string starting with =)
'=SUM(A1:A10)'  // → <f>SUM(A1:A10)</f>
'=B2*0.21'      // → <f>B2*0.21</f>

// Strings
'Hello'     // → <is><t>Hello</t></is> (inline string)

// Empty
null        // → <is><t></t></is>
undefined   // → <is><t></t></is>
```

### Validation Errors

| Condition | Error message |
|---|---|
| No sheets provided | `At least one sheet required` |
| Row exceeds 16,384 cells | `Row {n} exceeds Excel column limit (16384)` |
| Sheet exceeds 1,048,576 rows | `Sheet "{name}" exceeds Excel row limit (1048576)` |

---

## xd-pdf

### `generatePdfFromMarkdown(markdown, outputPath, options?)` → `string`

Parses Markdown, lays out content across pages, and writes a PDF 1.4 file.

| Param | Type | Required | Description |
|---|---|---|---|
| `markdown` | `string` | yes | Markdown source text |
| `outputPath` | `string` | yes | Destination file path |
| `options.title` | `string` | no | PDF metadata title (default: `'Document'`) |
| `options.author` | `string` | no | PDF metadata author (default: `'Markdown2PDF'`) |

### Supported Markdown Syntax

#### Block Elements

| Syntax | Rendering |
|---|---|
| `# Heading` through `###### Heading` | Bold text, size 22pt down to 12pt |
| Paragraphs (blank line separated) | 12pt text with 10pt spacing |
| `- item` / `* item` / `+ item` | Bulleted list with `- ` prefix |
| `1. item` | Numbered list with `1. ` prefix |
| `\| cell \| cell \|` | Table with bold header, underline separator |
| `` ``` code ``` `` | Indented Courier monospace block |
| `> quote` | Indented italic text |
| `---` / `***` | Horizontal rule (full-width line) |

#### Inline Elements

| Syntax | Rendering |
|---|---|
| `**bold**` | Helvetica-Bold |
| `*italic*` | Helvetica-Oblique |
| `` `code` `` | Courier monospace |
| `[text](url)` | Text rendered (URL not clickable in output) |

### Output Characteristics

| Property | Value |
|---|---|
| PDF version | 1.4 |
| Page size | US Letter (612 × 792 pt) |
| Margins | 50 pt all sides |
| Compression | Deflate (FlateDecode) |
| Fonts | Type1 (Helvetica family + Courier) |
| Encoding | WinAnsi (Latin-1 subset) |

### Unicode Transliteration

Non-WinAnsi characters are mapped to ASCII approximations. Full mapping:

| Input | Output | Input | Output |
|---|---|---|---|
| ą Ą | a A | → | -> |
| ć Ć | c C | ← | <- |
| ę Ę | e E | • | * |
| ł Ł | l L | … | ... |
| ń Ń | n N | — | -- |
| ó Ó | o O | – | - |
| ś Ś | s S | „ " " | " |
| ź Ź | z Z | ' ' | ' |
| ż Ż | z Z | × | x |

Unmapped characters are replaced with `?`.