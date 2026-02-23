/* 
 * Copyright (c) 2026 Jakub Śledzikowski <jsledzikowski.web@gmail.com>
 */

import fs from 'node:fs';
import zlib from 'node:zlib';

// ----------------------------------------------------------------------
// Constants and helpers
// ----------------------------------------------------------------------
const PAGE_WIDTH = 612;
const PAGE_HEIGHT = 792;
const MARGIN = 50;
const CONTENT_WIDTH = PAGE_WIDTH - 2 * MARGIN;
const DEFAULT_FONT_SIZE = 12;
const LINE_HEIGHT = 14;
const PARAGRAPH_SPACING = 10;
const LIST_INDENT = 20;
const CODE_BLOCK_INDENT = 20;

const FONTS = {
 regular: { name: 'Helvetica' },
 bold: { name: 'Helvetica-Bold' },
 italic: { name: 'Helvetica-Oblique' },
 boldItalic: { name: 'Helvetica-BoldOblique' },
 code: { name: 'Courier' }
};

const CHAR_WIDTHS = (() => {
 const widths = new Array(256).fill(0.6);
 'iIl1!.,;: '.split('').forEach(c => widths[c.charCodeAt(0)] = 0.3);
 'wmMW'.split('').forEach(c => widths[c.charCodeAt(0)] = 0.8);
 return widths;
})();

function stringWidth(str, fontSize, isMonospace = false) {
 if (isMonospace) return str.length * 0.6 * fontSize;
 let w = 0;
 for (let i = 0; i < str.length; i++) {
  const code = str.charCodeAt(i);
  w += (CHAR_WIDTHS[code] || 0.6) * fontSize;
 }
 return w;
}

const UNICODE_MAP = {
 'ą':'a','Ą':'A','ć':'c','Ć':'C','ę':'e','Ę':'E','ł':'l','Ł':'L',
 'ń':'n','Ń':'N','ó':'o','Ó':'O','ś':'s','Ś':'S','ż':'z','Ż':'Z','ź':'z','Ź':'Z',
 '—': '--', '–': '-', '−': '-',
 '“': '"', '”': '"', '„': '"', '‘': "'", '’': "'", '‚': "'",
 '…': '...',
 '→': '->', '←': '<-', '↑': '^', '↓': 'v',
 '×': 'x', '÷': '/', '≈': '~', '≠': '!=', '≤': '<=', '≥': '>=',
 '•': '*', '·': '.', '°': ' deg', '±': '+/-',
 '\u00A0': ' ',
};

function unicodeToAscii(str) {
 return String(str).replace(/[^\x00-\x7F]/g, c => UNICODE_MAP[c] || '?');
}

function escapePdfString(s) {
 return s.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
}

// ----------------------------------------------------------------------
// Markdown parser
// ----------------------------------------------------------------------
const markdownParser = {
 parse: function(text) {
  const lines = text.split(/\r?\n/);
  const blocks = [];
  let i = 0;
  while (i < lines.length) {
   const line = lines[i].trimEnd();
   if (line === '') { i++; continue; }

   const headerMatch = line.match(/^(#{1,6})\s+(.*)$/);
   if (headerMatch) {
    blocks.push({ type: 'heading', level: headerMatch[1].length, text: headerMatch[2] });
    i++; continue;
   }

   if (line.match(/^(-{3,}|\*{3,})$/)) {
    blocks.push({ type: 'hr' }); i++; continue;
   }

   if (line.startsWith('>')) {
    blocks.push({ type: 'blockquote', text: line.substring(1).trim() }); i++; continue;
   }

   if (line.startsWith('```')) {
    let codeLines = []; i++;
    while (i < lines.length && !lines[i].trim().startsWith('```')) {
     codeLines.push(lines[i]); i++;
    }
    i++;
    blocks.push({ type: 'code', text: codeLines.join('\n') });
    continue;
   }

   const unorderedMatch = line.match(/^([-*+])\s+(.*)$/);
   const orderedMatch = line.match(/^(\d+)\.\s+(.*)$/);
   if (unorderedMatch || orderedMatch) {
    const items = []; let ordered = false; let j = i;
    while (j < lines.length) {
     const l = lines[j].trimEnd();
     if (!l) break;
     const um = l.match(/^([-*+])\s+(.*)$/);
     const om = l.match(/^(\d+)\.\s+(.*)$/);
     if (!um && !om) break;
     if (om) ordered = true;
     items.push({ type: 'listItem', text: um ? um[2] : om[2] });
     j++;
    }
    blocks.push({ type: 'list', items, ordered });
    i = j; continue;
   }

   if (line.includes('|') && i + 1 < lines.length && lines[i+1].match(/^[\s\|:-]+$/)) {
    const headerRow = line.split('|').map(cell => cell.trim()).filter(c => c !== '');
    const alignRow = lines[i+1].split('|').map(cell => cell.trim());
    const rows = []; let j = i + 2;
    while (j < lines.length && lines[j].includes('|')) {
     const row = lines[j].split('|').map(cell => cell.trim()).filter(c => c !== '');
     if (row.length) rows.push(row);
     j++;
    }
    blocks.push({ type: 'table', header: headerRow, rows, align: alignRow });
    i = j; continue;
   }

   let paraLines = []; let j = i;
   while (j < lines.length && lines[j].trim() !== '') {
    paraLines.push(lines[j].trim()); j++;
   }
   const paraText = paraLines.join(' ');
   const spans = this._parseInline(paraText);
   blocks.push({ type: 'paragraph', spans });
   i = j;
  }
  return blocks;
 },

 _parseInline: function(text) {
  const spans = []; let pos = 0; const len = text.length;
  while (pos < len) {
   if (text.substr(pos, 2) === '**') {
    const end = text.indexOf('**', pos + 2);
    if (end !== -1) { spans.push({ style: 'bold', text: text.substring(pos + 2, end) }); pos = end + 2; continue; }
   }
   if (text[pos] === '*') {
    const end = text.indexOf('*', pos + 1);
    if (end !== -1 && text[end+1] !== '*') { spans.push({ style: 'italic', text: text.substring(pos + 1, end) }); pos = end + 1; continue; }
   }
   if (text[pos] === '`') {
    const end = text.indexOf('`', pos + 1);
    if (end !== -1) { spans.push({ style: 'code', text: text.substring(pos + 1, end) }); pos = end + 1; continue; }
   }
   if (text.substr(pos, 1) === '[') {
    const closeBracket = text.indexOf(']', pos);
    const openParen = text.indexOf('(', closeBracket);
    if (closeBracket !== -1 && openParen === closeBracket + 1) {
     const closeParen = text.indexOf(')', openParen);
     if (closeParen !== -1) {
      const linkText = text.substring(pos + 1, closeBracket);
      spans.push({ style: 'link', text: linkText });
      pos = closeParen + 1; continue;
     }
    }
   }
   let nextSpecial = len;
   const specials = ['**', '*', '`', '['];
   for (const s of specials) {
    const idx = text.indexOf(s, pos);
    if (idx !== -1 && idx < nextSpecial) nextSpecial = idx;
   }
   if (nextSpecial > pos) {
    spans.push({ style: 'normal', text: text.substring(pos, nextSpecial) });
    pos = nextSpecial;
   } else {
    spans.push({ style: 'normal', text: text.substring(pos) });
    pos = len;
   }
  }
  return spans;
 }
};

// ----------------------------------------------------------------------
// Layout engine
// ----------------------------------------------------------------------
const layout = {
 y: PAGE_HEIGHT - MARGIN,
 page: 1,
 elements: [],

 addElement: function(el) {
  this.elements.push({ ...el, page: this.page });
 },

 checkSpace: function(height) {
  if (this.y - height < MARGIN) {
   this.page++;
   this.y = PAGE_HEIGHT - MARGIN;
   return true;
  }
  return false;
 },

 renderBlocks: function(blocks) {
  for (const block of blocks) {
   switch (block.type) {
    case 'heading': this.renderHeading(block); break;
    case 'paragraph': this.renderParagraph(block); break;
    case 'list': this.renderList(block); break;
    case 'table': this.renderTable(block); break;
    case 'hr': this.renderHr(); break;
    case 'blockquote': this.renderBlockquote(block); break;
    case 'code': this.renderCodeBlock(block); break;
   }
  }
 },

 renderHeading: function(h) {
  const fontSize = 24 - (h.level * 2);
  const lineHeight = fontSize * 1.2;
  this.checkSpace(lineHeight + 4);
  this.y -= lineHeight;
  this.addElement({ type: 'text', x: MARGIN, y: this.y, text: h.text, fontSize, style: 'bold', width: CONTENT_WIDTH });
  this.y -= 4;
 },

 renderParagraph: function(p) {
  const lines = this.wrapSpans(p.spans, CONTENT_WIDTH, DEFAULT_FONT_SIZE);
  const lineHeight = LINE_HEIGHT;
  for (const line of lines) {
   this.checkSpace(lineHeight);
   this.y -= lineHeight;
   let x = MARGIN;
   for (const span of line) {
    const isCode = span.style === 'code';
    const w = stringWidth(span.text, DEFAULT_FONT_SIZE, isCode);
    this.addElement({ type: 'text', x, y: this.y, text: span.text, fontSize: DEFAULT_FONT_SIZE, style: span.style, width: w });
    x += w;
   }
  }
  this.y -= PARAGRAPH_SPACING;
 },

 renderList: function(list) {
  const indent = LIST_INDENT;
  for (let idx = 0; idx < list.items.length; idx++) {
   const item = list.items[idx];
   const bullet = list.ordered ? `${idx+1}. ` : '- ';
   const bulletWidth = stringWidth(bullet, DEFAULT_FONT_SIZE);
   const spans = [{ style: 'normal', text: item.text }];
   const lines = this.wrapSpans(spans, CONTENT_WIDTH - indent - bulletWidth, DEFAULT_FONT_SIZE);
   const lineHeight = LINE_HEIGHT;
   for (let i = 0; i < lines.length; i++) {
    this.checkSpace(lineHeight);
    this.y -= lineHeight;
    let x = MARGIN;
    if (i === 0) {
     this.addElement({ type: 'text', x, y: this.y, text: bullet, fontSize: DEFAULT_FONT_SIZE, style: 'normal', width: bulletWidth });
     x += bulletWidth;
    } else {
     x += indent;
    }
    for (const span of lines[i]) {
     const w = stringWidth(span.text, DEFAULT_FONT_SIZE);
     this.addElement({ type: 'text', x, y: this.y, text: span.text, fontSize: DEFAULT_FONT_SIZE, style: span.style, width: w });
     x += w;
    }
   }
   this.y -= 4;
  }
  this.y -= PARAGRAPH_SPACING;
 },

 renderTable: function(table) {
  const colCount = table.header.length;
  const colWidths = new Array(colCount).fill(0);
  const measureCell = (cell) => stringWidth(cell, DEFAULT_FONT_SIZE) + 10;
  table.header.forEach((cell, i) => colWidths[i] = Math.max(colWidths[i], measureCell(cell)));
  table.rows.forEach(row => {
   row.forEach((cell, i) => colWidths[i] = Math.max(colWidths[i], measureCell(cell)));
  });
  let totalWidth = colWidths.reduce((a, b) => a + b, 0);
  if (totalWidth > CONTENT_WIDTH) {
   const scale = CONTENT_WIDTH / totalWidth;
   colWidths.forEach((w, i) => colWidths[i] = w * scale);
   totalWidth = CONTENT_WIDTH;
  }
  const lineHeight = LINE_HEIGHT;
  this.checkSpace(lineHeight + 2);
  this.y -= lineHeight;
  let x = MARGIN;
  for (let i = 0; i < colCount; i++) {
   const w = colWidths[i];
   this.addElement({ type: 'text', x, y: this.y, text: table.header[i], fontSize: DEFAULT_FONT_SIZE, style: 'bold', width: w });
   x += w;
  }
  this.y -= 2;
  this.addElement({ type: 'line', x1: MARGIN, y1: this.y, x2: MARGIN + totalWidth, y2: this.y, width: 1 });
  this.y -= 4;
  for (const row of table.rows) {
   this.checkSpace(lineHeight);
   this.y -= lineHeight;
   x = MARGIN;
   for (let i = 0; i < colCount; i++) {
    const w = colWidths[i];
    this.addElement({ type: 'text', x, y: this.y, text: row[i] || '', fontSize: DEFAULT_FONT_SIZE, style: 'normal', width: w });
    x += w;
   }
  }
  this.y -= PARAGRAPH_SPACING;
 },

 renderHr: function() {
  this.checkSpace(4);
  this.y -= 4;
  this.addElement({ type: 'line', x1: MARGIN, y1: this.y, x2: PAGE_WIDTH - MARGIN, y2: this.y, width: 1 });
  this.y -= 4;
 },

 renderBlockquote: function(bq) {
  const indent = 20;
  const spans = [{ style: 'italic', text: bq.text }];
  const lines = this.wrapSpans(spans, CONTENT_WIDTH - indent, DEFAULT_FONT_SIZE);
  const lineHeight = LINE_HEIGHT;
  for (const line of lines) {
   this.checkSpace(lineHeight);
   this.y -= lineHeight;
   let x = MARGIN + indent;
   for (const span of line) {
    const w = stringWidth(span.text, DEFAULT_FONT_SIZE, span.style === 'code');
    this.addElement({ type: 'text', x, y: this.y, text: span.text, fontSize: DEFAULT_FONT_SIZE, style: span.style, width: w });
    x += w;
   }
  }
  this.y -= PARAGRAPH_SPACING;
 },

 renderCodeBlock: function(cb) {
  const lines = cb.text.split('\n');
  const fontSize = DEFAULT_FONT_SIZE;
  const lineHeight = fontSize * 1.2;
  const indent = CODE_BLOCK_INDENT;
  for (const line of lines) {
   if (line.trim() === '') { this.y -= lineHeight * 0.5; continue; }
   this.checkSpace(lineHeight);
   this.y -= lineHeight;
   this.addElement({ type: 'text', x: MARGIN + indent, y: this.y, text: line, fontSize, style: 'code', width: CONTENT_WIDTH - indent });
  }
  this.y -= PARAGRAPH_SPACING;
 },

 wrapSpans: function(spans, maxWidth, fontSize) {
  const lines = []; let currentLine = []; let currentWidth = 0;
  for (const span of spans) {
   const words = span.text.split(/(\s+)/);
   for (const word of words) {
    if (word === '') continue;
    const isCode = span.style === 'code';
    const wordWidth = stringWidth(word, fontSize, isCode);
    if (currentWidth + wordWidth > maxWidth && currentLine.length > 0) {
     lines.push(currentLine);
     currentLine = []; currentWidth = 0;
    }
    currentLine.push({ style: span.style, text: word });
    currentWidth += wordWidth;
   }
  }
  if (currentLine.length) lines.push(currentLine);
  return lines;
 }
};

// ----------------------------------------------------------------------
// PDF Builder (binary-safe)
// ----------------------------------------------------------------------
const pdfBuilder = {
 objects: [],
 nextId: 1,
 offsets: [],

 addObject: function(content) {
  const id = this.nextId++;
  let buffer;
  if (typeof content === 'string') {
   buffer = Buffer.from(content, 'latin1');
  } else if (Buffer.isBuffer(content)) {
   buffer = content;
  } else {
   throw new Error('Invalid object content');
  }
  this.objects.push({ id, buffer });
  return id;
 },

 build: function(layout, title, author = 'Markdown2PDF') {
  const fontObjs = {};
  for (const [style, info] of Object.entries(FONTS)) {
   const fontDef = '<<\n/Type /Font\n/Subtype /Type1\n/BaseFont /' + info.name + '\n/Encoding /WinAnsiEncoding\n>>';
   fontObjs[style] = this.addObject(fontDef);
  }

  const resources = '<<\n/Font <<\n  /F1 ' + fontObjs.regular + ' 0 R\n  /F2 ' + fontObjs.bold + ' 0 R\n  /F3 ' + fontObjs.italic + ' 0 R\n  /F4 ' + fontObjs.boldItalic + ' 0 R\n  /F5 ' + fontObjs.code + ' 0 R\n>>\n>>';
  const resourcesId = this.addObject(resources);

  const pages = [];
  for (const el of layout.elements) {
   if (!pages[el.page]) pages[el.page] = [];
   pages[el.page].push(el);
  }

  const pageIds = [];
  for (let p = 1; p <= layout.page; p++) {
   const pageEls = pages[p] || [];
   const commands = [];
   for (const el of pageEls) {
    if (el.type === 'text') {
     let fontResource = '/F1';
     if (el.style === 'bold') fontResource = '/F2';
     else if (el.style === 'italic') fontResource = '/F3';
     else if (el.style === 'boldItalic') fontResource = '/F4';
     else if (el.style === 'code') fontResource = '/F5';
     const safeText = escapePdfString(unicodeToAscii(el.text));
     commands.push('BT\n' + fontResource + ' ' + el.fontSize + ' Tf\n' + el.x + ' ' + el.y + ' Td\n(' + safeText + ') Tj\nET');
    } else if (el.type === 'line') {
     commands.push(el.x1 + ' ' + el.y1 + ' m\n' + el.x2 + ' ' + el.y2 + ' l\n' + el.width + ' w\nS');
    }
   }
   const streamContent = commands.join('\n');
   const compressed = zlib.deflateSync(streamContent);
   const streamObj = this.addObject(
    '<<\n/Length ' + compressed.length + '\n/Filter /FlateDecode\n>>\nstream\n' + compressed.toString('binary') + '\nendstream'
   );

   const pageDef = '<<\n/Type /Page\n/Parent PAGES_REF\n/MediaBox [0 0 612 792]\n/Resources ' + resourcesId + ' 0 R\n/Contents ' + streamObj + ' 0 R\n>>';
   const pageId = this.addObject(pageDef);
   pageIds.push(pageId);
  }

  const pagesDef = '<<\n/Type /Pages\n/Kids [' + pageIds.map(id => id + ' 0 R').join(' ') + ']\n/Count ' + pageIds.length + '\n>>';
  const pagesId = this.addObject(pagesDef);

  for (const obj of this.objects) {
   const str = obj.buffer.toString('latin1');
   if (str.includes('PAGES_REF')) {
    const newStr = str.replace('PAGES_REF', pagesId + ' 0 R');
    obj.buffer = Buffer.from(newStr, 'latin1');
   }
  }

  const catalogDef = '<<\n/Type /Catalog\n/Pages ' + pagesId + ' 0 R\n>>';
  const catalogId = this.addObject(catalogDef);

  const creationDate = 'D:' + new Date().toISOString().replace(/[-:T]/g, '').replace(/\..+/, '') + 'Z';
  const infoDef = '<<\n/Title (' + escapePdfString(unicodeToAscii(title || 'Document')) + ')\n/Author (' + escapePdfString(unicodeToAscii(author)) + ')\n/Creator (markdown2pdf native)\n/CreationDate (' + creationDate + ')\n>>';
  const infoId = this.addObject(infoDef);

  const parts = [];
  parts.push(Buffer.from('%PDF-1.4\n%\xFF\xFF\xFF\xFF\n', 'binary'));

  this.offsets = [];
  for (const obj of this.objects) {
   this.offsets.push(Buffer.byteLength(Buffer.concat(parts)));
   parts.push(Buffer.from(obj.id + ' 0 obj\n', 'binary'));
   parts.push(obj.buffer);
   parts.push(Buffer.from('\nendobj\n', 'binary'));
  }

  const xrefOffset = Buffer.byteLength(Buffer.concat(parts));
  let xref = 'xref\n0 ' + (this.objects.length + 1) + '\n';
  xref += '0000000000 65535 f \n';
  for (const offset of this.offsets) {
   xref += String(offset).padStart(10, '0') + ' 00000 n \n';
  }

  const trailer = 'trailer\n<<\n/Size ' + (this.objects.length + 1) + '\n/Root ' + catalogId + ' 0 R\n/Info ' + infoId + ' 0 R\n>>\nstartxref\n' + xrefOffset + '\n%%EOF';
  parts.push(Buffer.from(xref + trailer, 'binary'));
  return Buffer.concat(parts);
 }
};

// ----------------------------------------------------------------------
// Main function
// ----------------------------------------------------------------------
export function generatePdfFromMarkdown(markdownText, outputPath, options = {}) {
 const blocks = markdownParser.parse(markdownText);
 layout.y = PAGE_HEIGHT - MARGIN;
 layout.page = 1;
 layout.elements = [];
 layout.renderBlocks(blocks);
 const pdfBuffer = pdfBuilder.build(layout, options.title || 'Document', options.author);
 fs.writeFileSync(outputPath, pdfBuffer);
 return outputPath;
}