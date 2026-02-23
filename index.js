/* 
 * Copyright (c) 2026 Jakub Śledzikowski <jsledzikowski.web@gmail.com>
 * xd-makeFiles — unified entry point
 */
import fs from 'node:fs';
import { createZip, generateZip } from './xd-zip/zip.js';
import { generateDocx } from './xd-docx/docx.js';
import { generateXlsx } from './xd-xls/xls.js';
import { generatePdfFromMarkdown } from './xd-pdf/pdf.js';

export { createZip, generateZip, generateDocx, generateXlsx, generatePdfFromMarkdown };

const generators = {
 zip: (opts) => {
  const { outputPath, files } = opts;
  if (!outputPath) throw new Error('outputPath required');
  if (!files || !Array.isArray(files)) throw new Error('files[] required for zip');
  const zip = createZip();
  for (const f of files) {
   if (f.name && f.content) zip.addFile(f.name, f.content);
  }
  fs.writeFileSync(outputPath, zip.build());
  return outputPath;
 },
 docx: (opts) => generateDocx(opts),
 xlsx: (opts) => generateXlsx(opts),
 pdf: (opts) => {
  const { outputPath, markdown, content, title, author } = opts;
  if (!outputPath) throw new Error('outputPath required');
  const md = markdown || content;
  if (!md) throw new Error('markdown or content required for pdf');
  return generatePdfFromMarkdown(md, outputPath, { title, author });
 }
};

generators.doc = generators.docx;
generators.xls = generators.xlsx;
generators.excel = generators.xlsx;

/**
 * Unified file generator — routes by format or output extension.
 *
 * @param {string} format - 'zip' | 'docx' | 'xlsx' | 'pdf' (or alias)
 * @param {object} opts   - format-specific options (always includes outputPath)
 * @returns {string} outputPath
 */
export const makeFile = (format, opts = {}) => {
 let fmt = format;
 if (!fmt && opts.outputPath) {
  fmt = opts.outputPath.split('.').pop();
 }
 if (!fmt) throw new Error('format required (zip, docx, xlsx, pdf)');
 fmt = fmt.toLowerCase().replace(/^\./, '');
 const gen = generators[fmt];
 if (!gen) {
  const supported = [...new Set(Object.keys(generators))].join(', ');
  throw new Error('Unsupported format: "' + fmt + '". Use: ' + supported);
 }
 return gen(opts);
};

export default makeFile;
