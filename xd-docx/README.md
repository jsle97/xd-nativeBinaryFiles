# xd-docx

Native `.docx` generator for Node.js. Builds valid Office Open XML (OOXML) Word documents from structured data — zero external dependencies beyond the sibling `xd-zip` module.

## Features

- **6 content types** — headings (H1–H6), paragraphs, tables, ordered/unordered lists, images (PNG)
- **Text formatting** — bold, italic, underline — combinable in a single run
- **Flexible input** — accepts structured sections, plain strings, or mixed objects with `title`/`header`/`heading` keys
- **Image embedding** — PNG buffers are packed as DrawingML inline drawings with configurable dimensions
- **Input validation** — null byte detection, prototype chain verification against injection
- **OOXML compliant** — opens correctly in Microsoft Word, LibreOffice Writer, Google Docs

## API

### `generateDocx(opts)` → `string` (outputPath)

```js
import { generateDocx } from './docx.js';

generateDocx({
 outputPath: 'output.docx',
 title: 'Document Title',         // optional — rendered as H1
 content: 'Intro paragraph text',  // optional — split by \n into paragraphs
 paragraphs: ['Para 1', 'Para 2'], // optional — array of strings or {text} objects
 sections: [                       // optional — structured content blocks
  { type: 'heading', text: 'Section', level: 2 },
  { type: 'text', text: 'Body text', options: { bold: true } },
  { type: 'table', rows: [['A', 'B'], ['1', '2']] },
  { type: 'list', items: ['First', 'Second'], ordered: true },
  { type: 'image', pngBuffer: buf, width: 400, height: 300, title: 'Photo' }
 ]
});
```

### Section Types

| Type | Required fields | Optional fields |
|---|---|---|
| `heading` | `text` | `level` (1–6, default: 1) |
| `text` | `text` | `options: { bold, italic, underline }` |
| `paragraph` | `text` | `options: { bold, italic, underline }` |
| `table` | `rows` (2D array) | — |
| `list` | `items` (string array) | `ordered` (boolean, default: false) |
| `image` | `pngBuffer` (Buffer) | `width`, `height` (px), `title` |

### Flexible Section Input

The `sections` array accepts multiple formats that are normalized automatically:

```js
// All of these produce the same output:
sections: ['Plain text string']
sections: [{ type: 'text', text: 'Explicit type' }]
sections: [{ title: 'Heading', content: 'Body text' }]   // → heading + text blocks
sections: [{ header: 'Heading', text: 'Body' }]           // → same result
sections: [{ heading: 'Heading', text: 'Body', level: 3 }] // → H3 + text
```

## Internals

### OOXML Package Structure

A `.docx` file is a ZIP archive containing:

```
output.docx (ZIP)
├── [Content_Types].xml          Content type registry
├── _rels/.rels                  Package relationships
├── word/
│   ├── document.xml             Document body (paragraphs, tables, etc.)
│   ├── styles.xml               Font definitions, heading styles (H1–H6)
│   ├── settings.xml             Editor settings (zoom, tabs, hyphenation)
│   ├── numbering.xml            List definitions (decimal + bullet)
│   ├── _rels/document.xml.rels  Document-level relationships
│   └── media/                   Embedded images
│       └── image1.png
└── docProps/
    ├── app.xml                  Application metadata
    └── core.xml                 Creator, creation timestamp
```

### XML Generation

All XML is assembled via string concatenation through the `xml` object literal — no DOM construction, no template engine. Each method returns a complete XML fragment:

| Method | Output |
|---|---|
| `xml.document(body)` | Full `w:document` with namespaces, body, section properties |
| `xml.p(text, opts)` | `w:p` with optional `w:rPr` (bold/italic/underline) |
| `xml.heading(text, level)` | `w:p` with `w:pStyle` reference to heading style |
| `xml.table(rows)` | `w:tbl` with auto-width, single borders, grid columns |
| `xml.list(items, ordered)` | Multiple `w:p` with `w:numPr` referencing numbering definitions |
| `xml.drawing(relId, w, h)` | DrawingML inline image with EMU dimensions (`px × 9525`) |

### Content Validation

Two safety checks run on every section and table cell:

1. **Null byte scan** — rejects strings containing `\x00` (prevents XML injection via null terminators)
2. **Prototype verification** — objects are checked against an allowlist (`Object`, `Array`, `Buffer`, `Uint8Array`) to block prototype pollution payloads

### Image Pipeline

```
PNG Buffer → media/image{n}.png (in ZIP)
           → rId{n+3} relationship (in document.xml.rels)
           → DrawingML wp:inline (in document.xml)
           → Dimensions: width × 9525 EMU, height × 9525 EMU
```

Relationship IDs start at `rId4` because `rId1–3` are reserved for styles, settings, and numbering.

## Page Setup

Default page configuration (US Letter):

| Property | Value |
|---|---|
| Page width | 12240 twips (8.5") |
| Page height | 15840 twips (11") |
| Margins (all) | 1440 twips (1") |
| Header/footer | 720 twips (0.5") |
| Default font | Calibri 11pt |
| Heading 1 font | Calibri Light 16pt, bold, color #2F5496 |

## Dependencies

- `node:fs` — file output
- `../xd-zip/zip.js` — ZIP container assembly
