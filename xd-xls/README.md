# xd-xls

Native `.xlsx` generator for Node.js. Builds valid Office Open XML (OOXML) Excel spreadsheets from arrays of data — zero external dependencies beyond the sibling `xd-zip` module.

## Features

- **5 cell types** — strings, numbers, dates, booleans, formulas
- **Multi-sheet** — unlimited worksheets with independent data
- **Column references** — correct A–Z, AA–AZ, BA–BZ... addressing (no 26-column limit)
- **Formula support** — cells starting with `=` are emitted as formula elements
- **Date serialization** — JavaScript `Date` objects converted to Excel serial date format
- **Excel limits enforced** — 16,384 columns, 1,048,576 rows per sheet
- **Sheet name sanitization** — 31-char limit, forbidden characters replaced, invalid starts corrected

## API

### `generateXlsx(opts)` → `string` (outputPath)

```js
import { generateXlsx } from './xls.js';

// Simple: single sheet from 2D array
generateXlsx({
 outputPath: 'output.xlsx',
 data: [
  ['Name', 'Age', 'Active'],
  ['Alice', 30, true],
  ['Bob', 25, false]
 ]
});

// Multi-sheet with formulas and dates
generateXlsx({
 outputPath: 'report.xlsx',
 sheets: [
  {
   name: 'Revenue',
   data: [
    ['Month', 'Amount', 'Tax'],
    ['January', 50000, '=B2*0.21'],
    ['February', 62000, '=B3*0.21'],
    ['Total', '=SUM(B2:B3)', '=SUM(C2:C3)']
   ]
  },
  {
   name: 'Timeline',
   data: [
    ['Event', 'Date'],
    ['Launch', new Date('2025-03-15')],
    ['Review', new Date('2025-06-01')]
   ]
  }
 ]
});
```

### Options

| Field | Type | Description |
|---|---|---|
| `outputPath` | `string` | File path for the generated `.xlsx` |
| `data` | `any[][]` | Shorthand: 2D array → single sheet named "Main" |
| `sheets` | `object[]` | Array of `{ name, data }` for multi-sheet workbooks |

When both `data` and `sheets` are provided, `data` is prepended as the first sheet.

### Cell Type Detection

Values are automatically typed based on JavaScript type:

| JS Type | Excel Type | XML Element | Example |
|---|---|---|---|
| `number` | Number | `<v>` | `42`, `3.14` |
| `Date` | Number + date format | `<v>` with style | `new Date()` |
| `boolean` | Boolean | `<v>` (0/1) | `true`, `false` |
| `string` starting with `=` | Formula | `<f>` | `'=SUM(A1:A10)'` |
| `string` (other) | Inline String | `<is><t>` | `'Hello'` |
| `null` / `undefined` | Empty string | `<is><t>` | — |

## Internals

### OOXML Package Structure

```
output.xlsx (ZIP)
├── [Content_Types].xml
├── _rels/.rels
├── xl/
│   ├── workbook.xml              Sheet registry
│   ├── styles.xml                Cell formats (includes date numFmt 164)
│   ├── sharedStrings.xml         Empty SST (inline strings used instead)
│   ├── _rels/workbook.xml.rels   Sheet + styles + strings relationships
│   └── worksheets/
│       ├── sheet1.xml            Row/cell data
│       └── sheet2.xml
└── docProps/
    ├── app.xml
    └── core.xml
```

### Column Letter Algorithm

Converts 0-based column index to Excel column letters. Handles arbitrary column counts:

```
0  → A       26 → AA      702 → AAA
1  → B       27 → AB      703 → AAB
25 → Z       51 → AZ      ...
```

The algorithm uses modular arithmetic with a decrementing loop — not a simple `charCodeAt + 65`, which breaks above column Z.

### Sheet Name Validation

Applied in order:

1. Truncate to 31 characters (Excel limit)
2. Replace forbidden characters `\ / ? * [ ] :` with `_`
3. If empty or starts with non-alpha/non-underscore → fallback to `Sheet{n}`

### Date Handling

JavaScript `Date` → Excel serial date number:

```
Excel epoch: 1899-12-30 (not 1900-01-01 due to Lotus 1-2-3 leap year bug)
Formula: Math.floor((date.getTime() - epoch.getTime()) / 86400000)
Style: numFmtId 164 → "yyyy-mm-dd"
```

### String Strategy

Uses **inline strings** (`<is><t>`) rather than the shared string table (`<sst>`). This avoids:
- Building and deduplicating a string index
- Managing `<si>` references across cells
- Extra complexity for minimal size benefit in typical documents

The `sharedStrings.xml` file is included (empty) for OOXML compliance.

## Limits

| Constraint | Value | Enforced |
|---|---|---|
| Max columns per row | 16,384 | Yes (throws) |
| Max rows per sheet | 1,048,576 | Yes (throws) |
| Sheet name length | 31 chars | Yes (truncates) |
| Sheet count | Unlimited | — |

## Dependencies

- `node:fs` — file output
- `../xd-zip/zip.js` — ZIP container assembly
