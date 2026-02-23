# xd-pdf

Native PDF generator from Markdown for Node.js. Three-layer pipeline — Markdown parser, page layout engine, and binary PDF builder — using only `node:fs` and `node:zlib`. No external dependencies.

## Features

- **Full Markdown support** — headings, paragraphs, bold/italic/code inline, fenced code blocks, ordered/unordered lists, tables, blockquotes, horizontal rules, links
- **Automatic pagination** — content flows across pages with configurable margins
- **Proportional text layout** — approximate Helvetica character widths for word wrapping
- **5 Type1 fonts** — Helvetica (regular, bold, italic, bold-italic) + Courier for code
- **Deflate compression** — page content streams compressed via `zlib.deflateSync()`
- **PDF 1.4 compliant** — valid xref table, proper object numbering, correct byte offsets
- **Unicode fallback** — Polish diacritics and special characters mapped to ASCII equivalents

## API

### `generatePdfFromMarkdown(markdown, outputPath, options?)` → `string`

```js
import { generatePdfFromMarkdown } from './pdf.js';

const md = `# Report Title

## Summary
Revenue grew **23%** with *strong* Q4 performance.

### Key Metrics

| Metric   | Value |
|----------|-------|
| Revenue  | $1.2M |
| Users    | 45K   |

## Next Steps
1. Expand to EU markets
2. Launch mobile app
3. Hire 5 engineers

> "Focus on what matters" — internal memo

\`\`\`js
const growth = revenue.map(r => r * 1.23);
\`\`\`
`;

generatePdfFromMarkdown(md, 'report.pdf', {
 title: 'Q1 Report',
 author: 'Finance Team'
});
```

### Options

| Field | Type | Default | Description |
|---|---|---|---|
| `title` | `string` | `'Document'` | PDF metadata title |
| `author` | `string` | `'Markdown2PDF'` | PDF metadata author |

## Architecture

Three independent layers, each implemented as an object literal:

```
Input (Markdown string)
  │
  ▼
┌──────────────────────────────────────────────┐
│  markdownParser.parse(text) → blocks[]       │  Layer 1: Parsing
│  _parseInline(text) → spans[]                │
└──────────────────────┬───────────────────────┘
                       │ blocks (heading, paragraph,
                       │ list, table, code, hr, blockquote)
                       ▼
┌──────────────────────────────────────────────┐
│  layout.renderBlocks(blocks)                 │  Layer 2: Layout
│  → elements[] with {x, y, page, style}       │
│  Automatic page breaks, text wrapping         │
└──────────────────────┬───────────────────────┘
                       │ positioned elements
                       ▼
┌──────────────────────────────────────────────┐
│  pdfBuilder.build(layout, title, author)     │  Layer 3: PDF Binary
│  → Buffer (valid PDF 1.4)                     │
│  Font objects, page trees, compressed streams │
└──────────────────────────────────────────────┘
```

## Internals

### Layer 1: Markdown Parser

`markdownParser.parse()` converts raw Markdown into a block tree. Detection order matters — fenced code blocks are checked before list items to avoid `*` conflicts:

| Priority | Pattern | Block Type |
|---|---|---|
| 1 | `#{1,6} text` | `heading` (level 1–6) |
| 2 | `---` / `***` | `hr` |
| 3 | `> text` | `blockquote` |
| 4 | `` ``` `` fenced | `code` |
| 5 | `- item` / `1. item` | `list` (items collected until blank line) |
| 6 | `\|cell\|` + separator | `table` (header + rows) |
| 7 | anything else | `paragraph` (with inline spans) |

Inline parsing (`_parseInline`) handles: `**bold**`, `*italic*`, `` `code` ``, `[link](url)`.

### Layer 2: Layout Engine

The `layout` object tracks cursor position (`y`), current page number, and a flat array of positioned elements. Each render method:

1. Calculates required height
2. Calls `checkSpace(height)` — if insufficient, increments page and resets `y`
3. Pushes elements with absolute `{x, y, page}` coordinates

Text wrapping uses `wrapSpans()` which splits on whitespace and accumulates word widths until `maxWidth` is exceeded.

#### Character Width Model

Approximate Helvetica proportional widths (as fraction of fontSize):

| Characters | Width factor |
|---|---|
| `i I l 1 ! . , ; :` (space) | 0.3 |
| `w m M W` | 0.8 |
| All others | 0.6 |
| Courier (monospace) | 0.6 (uniform) |

#### Page Layout Constants

| Constant | Value | Description |
|---|---|---|
| `PAGE_WIDTH` | 612 pt | US Letter width (8.5") |
| `PAGE_HEIGHT` | 792 pt | US Letter height (11") |
| `MARGIN` | 50 pt | All sides |
| `CONTENT_WIDTH` | 512 pt | Available text width |
| `DEFAULT_FONT_SIZE` | 12 pt | Body text |
| `LINE_HEIGHT` | 14 pt | Base line spacing |
| `PARAGRAPH_SPACING` | 10 pt | Gap between blocks |

Heading font sizes: `24 - (level × 2)` → H1: 22pt, H2: 20pt, H3: 18pt...

### Layer 3: PDF Builder

`pdfBuilder` constructs a valid PDF 1.4 binary:

1. **Font objects** — 5 Type1 fonts (`/Helvetica`, `/Helvetica-Bold`, `/Helvetica-Oblique`, `/Helvetica-BoldOblique`, `/Courier`) with WinAnsi encoding
2. **Resources dictionary** — maps `/F1`–`/F5` to font object references
3. **Page content streams** — drawing commands (`BT/ET` for text, `m/l/S` for lines), deflate-compressed
4. **Page tree** — `/Pages` → `/Page` objects with `PAGES_REF` placeholder, back-patched after tree construction
5. **Catalog + Info** — metadata with creation timestamp
6. **xref table** — byte-accurate offsets computed from accumulated `Buffer.concat()` sizes

#### PDF Operators Used

| Operator | Meaning | Context |
|---|---|---|
| `BT` / `ET` | Begin/end text object | Text rendering |
| `Tf` | Set font and size | `/F2 18 Tf` |
| `Td` | Move to position | `50 742 Td` |
| `Tj` | Show text string | `(Hello) Tj` |
| `m` | Move to point | Line drawing |
| `l` | Line to point | HR, table borders |
| `w` | Set line width | `1 w` |
| `S` | Stroke path | Render the line |

### Unicode Handling

PDF Type1 fonts use WinAnsi encoding (single-byte, Latin-1 subset). Characters outside this range are mapped to ASCII approximations via `UNICODE_MAP`:

```
Polish:  ą→a  ć→c  ę→e  ł→l  ń→n  ó→o  ś→s  ź→z  ż→z
Symbols: →  →->   ←→<-   •→*   …→...   —→--
Quotes:  „"→""   ''→''
Math:    ×→x   ÷→/   ≠→!=   ≤→<=   ≥→>=
```

This is a deliberate design tradeoff. Supporting full Unicode would require embedding TrueType font subsets with glyph tables, CMap resources, and ToUnicode mappings — adding significant complexity for a feature that affects primarily non-Latin scripts.

## Dependencies

- `node:fs` — file output
- `node:zlib` — deflate compression for PDF content streams
