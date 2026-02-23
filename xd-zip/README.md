# xd-zip

Native ZIP archive generator for Node.js. Implements the ZIP file format specification from raw binary buffers — no external dependencies.

## Features

- **CRC32** — precomputed 256-entry lookup table, bitwise polynomial division
- **ZIP64** — auto-activates when total size exceeds 4 GB or file count exceeds 65,535
- **Store method** — files are stored uncompressed (method 0), keeping the implementation minimal
- **UTF-8 filenames** — full Unicode support in archive entry names
- **Factory pattern** — `Object.create()` prototypal instantiation, no `class` keyword

## API

### `createZip()` → `ZipInstance`

Creates a new ZIP builder instance.

```js
import { createZip } from './zip.js';

const zip = createZip();
zip.addFile('readme.txt', 'Hello World');
zip.addFile('data.bin', someBuffer);
const buffer = zip.build(); // → Buffer (valid .zip)
```

#### `zip.addFile(name: string, content: string | Buffer)`

Adds a file entry. Strings are converted to UTF-8 buffers. Automatically enables ZIP64 mode when size/count thresholds are reached.

#### `zip.build()` → `Buffer`

Assembles the final ZIP archive: local file headers → file data → central directory → end of central directory record. Returns a single `Buffer` ready for `fs.writeFileSync()`.

### `generateZip(opts)` → `Promise<void>`

Convenience wrapper for one-shot archive creation.

```js
import { generateZip } from './zip.js';

await generateZip({
 outputPath: 'archive.zip',
 files: [
  { name: 'doc.txt', content: 'Hello' },
  { name: 'img.png', content: pngBuffer }
 ]
});
```

## Internals

### Binary Structure

```
┌─────────────────────────────────────────────────────┐
│ Local File Header #1  (30 bytes + name + extra)     │
│ File Data #1                                        │
│ Local File Header #2                                │
│ File Data #2                                        │
│ ...                                                 │
├─────────────────────────────────────────────────────┤
│ Central Directory Header #1  (46 bytes + name)      │
│ Central Directory Header #2                         │
│ ...                                                 │
├─────────────────────────────────────────────────────┤
│ End of Central Directory  (22 bytes)                │
│ (or ZIP64 EOCD: 56 + 20 + 22 bytes)                │
└─────────────────────────────────────────────────────┘
```

### CRC32 Implementation

Precomputed table using the standard polynomial `0xEDB88320` (reflected form of `0x04C11DB7`):

```
Table generation: 256 entries × 8-bit shift loop
Runtime: XOR + shift per byte, ~O(n) for n-byte input
```

The table is computed once at module load via an IIFE and shared across all instances.

### ZIP64 Activation

ZIP64 extensions are enabled transparently when either threshold is hit:

| Condition | Standard ZIP | ZIP64 |
|---|---|---|
| Total size | ≤ 4 GB | > 4 GB |
| File count | ≤ 65,535 | > 65,535 |
| Extra field (local) | 0 bytes | 20 bytes |
| Extra field (central) | 0 bytes | 28 bytes |
| EOCD | 22 bytes | 56 + 20 + 22 bytes |

Size fields use `0xFFFFFFFF` sentinel values with actual sizes in ZIP64 extra fields (`BigUInt64LE`).

### DOS Timestamp Encoding

```
Bits 31-25: Year (offset from 1980)
Bits 24-21: Month (1-12)
Bits 20-16: Day (1-31)
Bits 15-11: Hours (0-23)
Bits 10-5:  Minutes (0-59)
Bits 4-0:   Seconds/2 (0-29)
```

Packed into a single 32-bit integer via bitwise shifts.

## Used By

- **xd-docx** — OOXML `.docx` files are ZIP containers with XML entries
- **xd-xls** — OOXML `.xlsx` files follow the same ZIP-based packaging

## Node.js Dependency

`node:fs` (only in `generateZip` convenience wrapper)
