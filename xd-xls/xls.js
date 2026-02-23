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

const getCellType = (value) => {
 if (value === null || value === undefined) return { type: 'inlineStr', value: '' };
 if (typeof value === 'number') {
  return { type: 'n', value: value.toString() };
 }
 if (value instanceof Date) {
  const excelDate = Math.floor((value.getTime() - new Date('1899-12-30').getTime()) / (1000 * 60 * 60 * 24));
  return { type: 'n', value: excelDate.toString(), style: 1 };
 }
 if (typeof value === 'boolean') return { type: 'b', value: value ? '1' : '0' };
 if (typeof value === 'string' && value.startsWith('=')) {
  return { type: 'f', value: value.substring(1) };
 }
 return { type: 'inlineStr', value: String(value) };
};

const columnLetter = (index) => {
 let letters = '';
 let i = index + 1;
 while (i > 0) {
  i--;
  letters = String.fromCharCode(65 + (i % 26)) + letters;
  i = Math.floor(i / 26);
 }
 return letters;
};

const xml = {
 workbook: (sheets) => `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${sheets}</sheets></workbook>`,
 sheet: (name, sheetId, rid) => `<sheet name="${esc(name)}" sheetId="${sheetId}" r:id="${rid}"/>`,
 worksheet: (data) => {
  const rows = (data.rows || []).map((row, rowIndex) => {
   const cells = (row || []).map((cell, colIndex) => {
    const cellRef = columnLetter(colIndex) + (rowIndex + 1);
    const cellInfo = getCellType(cell);
    if (cellInfo.type === 'inlineStr') {
     return `<c r="${cellRef}" t="inlineStr"><is><t>${esc(cellInfo.value)}</t></is></c>`;
    }
    if (cellInfo.type === 'n') {
     return `<c r="${cellRef}"${cellInfo.style ? ` s="${cellInfo.style}"` : ''}><v>${cellInfo.value}</v></c>`;
    }
    if (cellInfo.type === 'b') {
     return `<c r="${cellRef}" t="b"><v>${cellInfo.value}</v></c>`;
    }
    if (cellInfo.type === 'f') {
     return `<c r="${cellRef}" t="f"><f>${esc(cellInfo.value)}</f></c>`;
    }
    return `<c r="${cellRef}"/>`;
   }).join('');
   return `<row r="${rowIndex + 1}">${cells}</row>`;
  }).join('');
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${rows}</sheetData></worksheet>`;
 },
 styles: () => `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><numFmts count="1"><numFmt numFmtId="164" formatCode="yyyy-mm-dd"/></numFmts><fonts count="1"><font><sz val="11"/><color indexed="8"/><name val="Calibri"/></font></fonts><fills count="1"><fill><patternFill patternType="none"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/></border></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="2"><xf/><xf numFmtId="164" applyNumberFormat="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles><dxfs count="0"/><tableStyles count="0" defaultTableStyle="TableStyleMedium2" defaultPivotStyle="PivotStyleLight16"/></styleSheet>`,
 strings: () => `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" count="0" uniqueCount="0"></sst>`,
 rels: (rels) => `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${rels}</Relationships>`,
 rel: (id, type, target) => `<Relationship Id="${id}" Type="${type}" Target="${target}"/>`,
 contentTypes: (overrides) => `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">${overrides}</Types>`,
 override: (partName, contentType) => `<Override PartName="${partName}" ContentType="${contentType}"/>`
};

export const generateXlsx = (opts) => {
 const { outputPath, sheets = [], data } = opts;
 const allSheets = [...sheets];
 if (data && Array.isArray(data)) {
  allSheets.unshift({ name: 'Main', data: data });
 }
 if (!Array.isArray(allSheets) || allSheets.length === 0) throw new Error('At least one sheet required');
 const zip = createZip();
 const validSheets = allSheets.map((sheet, index) => {
  let name = (sheet.name || `Sheet${index + 1}`).substring(0, 31);
  name = name.replace(/[\\\/\?\*\[\]:]/g, '_');
  if (!name.trim() || name.match(/^[^a-zA-Z_]/)) name = `Sheet${index + 1}`;
  const sheetData = Array.isArray(sheet.data) ? { rows: sheet.data } : (sheet.data || { rows: [] });
  return { ...sheet, name, data: sheetData };
 });
 validSheets.forEach(sheet => {
  if (sheet.data && sheet.data.rows) {
   sheet.data.rows.forEach((row, rowIndex) => {
    if (row && row.length > 16384) {
     throw new Error(`Row ${rowIndex + 1} exceeds Excel column limit (16384)`);
    }
   });
   if (sheet.data.rows.length > 1048576) {
    throw new Error(`Sheet "${sheet.name}" exceeds Excel row limit (1048576)`);
   }
  }
 });
 zip.addFile('_rels/.rels', xml.rels(xml.rel('rId1', 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument', 'xl/workbook.xml')));
 const contentTypes = [
  xml.override('/xl/workbook.xml', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml'),
  xml.override('/xl/styles.xml', 'application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml'),
  xml.override('/xl/sharedStrings.xml', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml')
 ];
 validSheets.forEach((_, i) => {
  contentTypes.push(xml.override(`/xl/worksheets/sheet${i + 1}.xml`, 'application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml'));
 });
 zip.addFile('[Content_Types].xml', xml.contentTypes(contentTypes.join('')));
 zip.addFile('xl/workbook.xml', xml.workbook(validSheets.map((sheet, i) => xml.sheet(sheet.name, i + 1, `rId${i + 1}`)).join('')));
 const sheetRels = validSheets.map((_, i) => xml.rel(`rId${i + 1}`, 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet', `worksheets/sheet${i + 1}.xml`));
 const stylesRelId = validSheets.length + 1;
 const stringsRelId = validSheets.length + 2;
 sheetRels.push(xml.rel(`rId${stylesRelId}`, 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles', 'styles.xml'));
 sheetRels.push(xml.rel(`rId${stringsRelId}`, 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/sharedStrings', 'sharedStrings.xml'));
 zip.addFile('xl/_rels/workbook.xml.rels', xml.rels(sheetRels.join('')));
 validSheets.forEach((sheet, i) => {
  zip.addFile(`xl/worksheets/sheet${i + 1}.xml`, xml.worksheet(sheet.data || { rows: [] }));
 });
 zip.addFile('xl/styles.xml', xml.styles());
 zip.addFile('xl/sharedStrings.xml', xml.strings());
 zip.addFile('docProps/app.xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties"><Application>hubLlm</Application></Properties>');
 zip.addFile('docProps/core.xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xsi:schemaLocation="http://purl.org/dc/terms/ http://purl.org/dc/dcmitype/ http://www.w3.org/2001/XMLSchema-instance" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:creator>hubLlm</dc:creator><dcterms:created xsi:type="dcterms:W3CDTF">' + new Date().toISOString() + '</dcterms:created></cp:coreProperties>');
 fs.writeFileSync(outputPath, zip.build());
 return outputPath;
};