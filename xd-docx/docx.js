/* 
 * Copyright (c) 2026 Jakub Śledzikowski <jsledzikowski.web@gmail.com>
 */
import fs from 'node:fs';
import { createZip } from '../xd-zip/zip.js';

const esc = (s) => {
 const str = String(s == null ? '' : s);
 return str
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;')
  .replace(/'/g, '&apos;');
};

const validateContent = (content) => {
 if (typeof content === 'string' && content.includes('\x00')) {
  throw new Error('Invalid content: contains null bytes');
 }
 if (typeof content === 'object' && content !== null) {
  const proto = Object.getPrototypeOf(content);
  const allowedProtos = [Object.prototype, Array.prototype, Buffer.prototype, Uint8Array.prototype];
  if (!allowedProtos.includes(proto) && proto !== null) {
   throw new Error('Invalid content: suspicious object prototype');
  }
 }
 return true;
};

const xml = {
 rels: (rels) => `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${rels}</Relationships>`,
 rel: (id, type, target) => `<Relationship Id="${id}" Type="${type}" Target="${target}"/>`,
 contentTypes: (defaults, overrides) => `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">${defaults}${overrides}</Types>`,
 default: (ext, contentType) => `<Default Extension="${ext}" ContentType="${contentType}"/>`,
 override: (partName, contentType) => `<Override PartName="${partName}" ContentType="${contentType}"/>`,
 document: (body) => `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><w:body>${body}<w:sectPr><w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="720" w:footer="720" w:gutter="0"/></w:sectPr></w:body></w:document>`,
 drawing: (relId, width, height, title) => {
  const cx = (width || 400) * 9525;
  const cy = (height || 300) * 9525;
  const name = esc(title || 'Image');
  return `<w:p><w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="1" name="${name}"/><wp:cNvGraphicFramePr><a:graphicFrameLocks xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" noChangeAspect="1"/></wp:cNvGraphicFramePr><a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="0" name="${name}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="${relId}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>`;
 },
 p: (text, options = {}) => {
  let rPr = '';
  if (options.bold) rPr += '<w:b/>';
  if (options.italic) rPr += '<w:i/>';
  if (options.underline) rPr += '<w:u w:val="single"/>';
  rPr = rPr ? `<w:rPr>${rPr}</w:rPr>` : '';
  return `<w:p><w:r>${rPr}<w:t xml:space="preserve">${esc(text)}</w:t></w:r></w:p>`;
 },
 table: (rows) => {
  const gridCols = rows[0] ? rows[0].map(() => '<w:gridCol w:w="2000"/>').join('') : '';
  const trs = rows.map(row => {
   const tcs = row.map(cell => {
    validateContent(cell);
    return '<w:tc><w:p><w:r><w:t xml:space="preserve">' + esc(cell == null ? '' : String(cell)) + '</w:t></w:r></w:p></w:tc>';
   }).join('');
   return '<w:tr>' + tcs + '</w:tr>';
  }).join('');
  return '<w:tbl><w:tblPr><w:tblW w:w="0" w:type="auto"/><w:tblBorders><w:top w:val="single"/><w:left w:val="single"/><w:bottom w:val="single"/><w:right w:val="single"/><w:insideH w:val="single"/><w:insideV w:val="single"/></w:tblBorders></w:tblPr><w:tblGrid>' + gridCols + '</w:tblGrid>' + trs + '</w:tbl>';
 },
 heading: (text, level = 1) => {
  const validLevels = [1, 2, 3, 4, 5, 6];
  const headingLevel = validLevels.includes(level) ? level : 1;
  return `<w:p><w:pPr><w:pStyle w:val="Heading${headingLevel}"/></w:pPr><w:r><w:t>${esc(text)}</w:t></w:r></w:p>`;
 },
 list: (items, ordered = false) => {
  return items.map(item => {
   validateContent(item);
   return `<w:p><w:pPr><w:numPr><w:ilvl w:val="0"/><w:numId w:val="${ordered ? '1' : '2'}"/></w:numPr></w:pPr><w:r><w:t>${esc(item)}</w:t></w:r></w:p>`;
  }).join('');
 },
 styles: () => `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:eastAsia="Times New Roman" w:cs="Times New Roman"/><w:sz w:val="22"/><w:szCs w:val="22"/></w:rPr></w:rPrDefault><w:pPrDefault/></w:docDefaults><w:latentStyles w:defLockedState="0" w:defUIPriority="99" w:defSemiHidden="0" w:defUnhideWhenUsed="0" w:defQFormat="0" w:count="371"><w:lsdException w:name="Normal" w:semiHidden="0" w:uiPriority="0" w:unhideWhenUsed="0" w:qFormat="1"/><w:lsdException w:name="Heading 1" w:semiHidden="0" w:uiPriority="9" w:unhideWhenUsed="0" w:qFormat="1"/><w:lsdException w:name="Heading 2" w:semiHidden="0" w:uiPriority="9" w:unhideWhenUsed="0" w:qFormat="1"/><w:lsdException w:name="Heading 3" w:semiHidden="0" w:uiPriority="9" w:unhideWhenUsed="0" w:qFormat="1"/><w:lsdException w:name="Heading 4" w:semiHidden="0" w:uiPriority="9" w:unhideWhenUsed="0" w:qFormat="1"/><w:lsdException w:name="Heading 5" w:semiHidden="0" w:uiPriority="9" w:unhideWhenUsed="0" w:qFormat="1"/><w:lsdException w:name="Heading 6" w:semiHidden="0" w:uiPriority="9" w:unhideWhenUsed="0" w:qFormat="1"/></w:latentStyles><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/><w:pPr><w:spacing w:after="0" w:line="240" w:lineRule="auto"/></w:pPr><w:rPr><w:sz w:val="22"/><w:szCs w:val="22"/></w:rPr></w:style><w:style w:type="character" w:default="1" w:styleId="DefaultParagraphFont"><w:name w:val="Default Paragraph Font"/><w:uiPriority w:val="1"/><w:semiHidden/><w:unhideWhenUsed/></w:style><w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="Heading 1"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:link w:val="Heading1Char"/><w:uiPriority w:val="9"/><w:qFormat/><w:rsid w:val="00F45F1F"/><w:pPr><w:keepNext/><w:keepLines/><w:spacing w:before="240"/><w:outlineLvl w:val="0"/></w:pPr><w:rPr><w:rFonts w:ascii="Calibri Light" w:eastAsia="Times New Roman" w:hAnsi="Calibri Light" w:cs="Times New Roman"/><w:b/><w:bCs/><w:color w:val="2F5496"/><w:sz w:val="32"/><w:szCs w:val="32"/></w:rPr></w:style><w:style w:type="character" w:customStyle="1" w:styleId="Heading1Char"><w:name w:val="Heading 1 Char"/><w:basedOn w:val="DefaultParagraphFont"/><w:link w:val="Heading1"/><w:uiPriority w:val="9"/><w:semiHidden/><w:unhideWhenUsed/><w:rsid w:val="00F45F1F"/><w:rPr><w:rFonts w:ascii="Calibri Light" w:eastAsia="Times New Roman" w:hAnsi="Calibri Light" w:cs="Times New Roman"/><w:b/><w:bCs/><w:color w:val="2F5496"/><w:sz w:val="32"/><w:szCs w:val="32"/></w:rPr></w:style></w:styles>`,
 settings: () => `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:settings xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:zoom w:percent="100"/><w:defaultTabStop w:val="720"/><w:hyphenationZone w:val="425"/><w:doNotHyphenateCaps/><w:evenAndOddHeaders/><w:characterSpacingControl w:val="doNotCompress"/></w:settings>`,
 numbering: () => `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:numbering xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:abstractNum w:abstractNumId="0"><w:multiLevelType w:val="multilevel"/><w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="decimal"/><w:pPr><w:ind w:left="720"/></w:pPr></w:lvl></w:abstractNum><w:abstractNum w:abstractNumId="1"><w:multiLevelType w:val="multilevel"/><w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="bullet"/><w:lvlText w:val="•"/><w:rPr><w:rFonts w:ascii="Symbol" w:hAnsi="Symbol" w:hint="default"/></w:rPr></w:lvl></w:abstractNum><w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num><w:num w:numId="2"><w:abstractNumId w:val="1"/></w:num></w:numbering>`
};

export const generateDocx = (opts) => {
 const { outputPath, title, content, sections = [], paragraphs } = opts;
 const normalizeSections = (input) => {
  const out = [];
  if (!input) return out;
  const arr = Array.isArray(input) ? input : [input];
  for (const s of arr) {
   if (s == null) continue;
   if (typeof s === 'string') {
    out.push({ type: 'text', text: s });
    continue;
   }
   if (typeof s === 'object') {
    if (s.type) { out.push(s); continue; }
    const heading = s.title || s.header || s.heading;
    const body = s.content || s.text;
    if (heading) out.push({ type: 'heading', text: heading, level: s.level || 2 });
    if (body) {
     const lines = String(body).split('\n');
     for (const line of lines) if (line.trim()) out.push({ type: 'text', text: line });
    }
    if (s.rows && Array.isArray(s.rows)) {
     out.push({ type: 'table', rows: s.rows });
    }
   }
  }
  return out;
 };
 const docSections = [];
 if (title) docSections.push({ type: 'heading', text: title, level: 1 });
 if (content) {
  const lines = String(content).split('\n');
  for (const line of lines) if (line.trim()) docSections.push({ type: 'text', text: line });
 }
 if (paragraphs && Array.isArray(paragraphs)) {
  for (const p of paragraphs) {
   if (typeof p === 'string') {
    docSections.push({ type: 'text', text: p });
   } else if (typeof p === 'object' && p.text) {
    docSections.push({ type: 'text', text: p.text });
   }
  }
 }
 const norm = normalizeSections(sections);
 for (const s of norm) docSections.push(s);
 docSections.forEach((section, index) => {
  validateContent(section);
  if (!section || typeof section !== 'object' || !section.type) throw new Error(`Section ${index} missing type`);
 });
 const zip = createZip();
 const imageFiles = [];
 const imageRels = [];
 let imageId = 1;
 const processedSections = docSections.map(section => {
  if (section.type === 'image' && section.pngBuffer) {
   validateContent(section.pngBuffer);
   const mediaName = `image${imageId}.png`;
   imageFiles.push({ name: mediaName, content: section.pngBuffer });
   const relId = `rId${imageId + 3}`;
   imageRels.push(xml.rel(relId, 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/image', `media/${mediaName}`));
   imageId++;
   return { ...section, relId };
  }
  return section;
 });
 const rootRels = [
  xml.rel('rId1', 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument', 'word/document.xml'),
  xml.rel('rId2', 'http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties', 'docProps/core.xml'),
  xml.rel('rId3', 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties', 'docProps/app.xml')
 ].join('');
 zip.addFile('_rels/.rels', xml.rels(rootRels));
 const defaults = [
  xml.default('rels', 'application/vnd.openxmlformats-package.relationships+xml'),
  xml.default('xml', 'application/xml'),
  xml.default('png', 'image/png')
 ].join('');
 const overrides = [
  xml.override('/word/document.xml', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml'),
  xml.override('/word/styles.xml', 'application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml'),
  xml.override('/word/settings.xml', 'application/vnd.openxmlformats-officedocument.wordprocessingml.settings+xml'),
  xml.override('/word/numbering.xml', 'application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml'),
  xml.override('/docProps/core.xml', 'application/vnd.openxmlformats-package.core-properties+xml'),
  xml.override('/docProps/app.xml', 'application/vnd.openxmlformats-officedocument.extended-properties+xml')
 ].join('');
 zip.addFile('[Content_Types].xml', xml.contentTypes(defaults, overrides));
 const bodyContent = processedSections.map(section => {
  if (section.type === 'text') return xml.p(section.text || '', section.options || {});
  if (section.type === 'heading') return xml.heading(section.text || '', section.level || 1);
  if (section.type === 'table') return xml.table(section.rows || []);
  if (section.type === 'list') return xml.list(section.items || [], section.ordered || false);
  if (section.type === 'image') return xml.drawing(section.relId, section.width, section.height, section.title);
  if (section.type === 'paragraph') return xml.p(section.text || '', section.options || {});
  return '';
 }).join('');
 zip.addFile('word/document.xml', xml.document(bodyContent));
 const mainRel = xml.rel('rId1', 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles', 'styles.xml');
 const settingsRel = xml.rel('rId2', 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/settings', 'settings.xml');
 const numberingRel = xml.rel('rId3', 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/numbering', 'numbering.xml');
 const allRels = [mainRel, settingsRel, numberingRel, ...imageRels].join('');
 zip.addFile('word/_rels/document.xml.rels', xml.rels(allRels));
 zip.addFile('word/styles.xml', xml.styles());
 zip.addFile('word/settings.xml', xml.settings());
 zip.addFile('word/numbering.xml', xml.numbering());
 imageFiles.forEach(img => {
  zip.addFile(`word/media/${img.name}`, img.content);
 });
 zip.addFile('docProps/app.xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties"><Application>hubLlm</Application></Properties>');
 zip.addFile('docProps/core.xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xsi:schemaLocation="http://purl.org/dc/terms/ http://purl.org/dc/dcmitype/ http://www.w3.org/2001/XMLSchema-instance" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:creator>hubLlm</dc:creator><dcterms:created xsi:type="dcterms:W3CDTF">' + new Date().toISOString() + '</dcterms:created></cp:coreProperties>');
 fs.writeFileSync(outputPath, zip.build());
 return outputPath;
};