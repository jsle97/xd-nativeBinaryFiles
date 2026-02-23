/* 
 * Copyright (c) 2026 Jakub Śledzikowski <jsledzikowski.web@gmail.com>
 */
import fs from 'node:fs';

const Zip = {
 files: [],
 useZip64: false,
 totalSize: 0,
 
 addFile(name, content) {
  if (typeof content === 'string') {
   content = Buffer.from(content, 'utf-8');
  }
  this.totalSize += content.length;
  if (this.totalSize > 4 * 1024 * 1024 * 1024 || this.files.length > 65535) {
   this.useZip64 = true;
  }
  this.files.push({ name, content });
 },
 
 _getDosTime(date = new Date()) {
  const year = date.getFullYear() - 1980;
  const month = date.getMonth() + 1;
  const day = date.getDate();
  const hours = date.getHours();
  const minutes = date.getMinutes();
  const seconds = Math.floor(date.getSeconds() / 2);
  return (year << 25) | (month << 21) | (day << 16) | (hours << 11) | (minutes << 5) | seconds;
 },
 
 _crc32: (() => {
  const crcTable = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
   let crc = i;
   for (let j = 0; j < 8; j++) {
    crc = (crc >>> 1) ^ (crc & 1 ? 0xEDB88320 : 0);
   }
   crcTable[i] = crc;
  }
  return (buf) => {
   let crc = 0xFFFFFFFF;
   for (let i = 0; i < buf.length; i++) {
    crc = crcTable[(crc ^ buf[i]) & 0xFF] ^ (crc >>> 8);
   }
   return (crc ^ 0xFFFFFFFF) >>> 0;
  };
 })(),
  
 _buildLocalFileHeader(file, offset) {
  const dosTime = this._getDosTime();
  const crc32 = this._crc32(file.content);
  const compressedSize = file.content.length;
  const uncompressedSize = file.content.length;
  const header = Buffer.alloc(30);
  header.writeUInt32LE(0x04034b50, 0);
  header.writeUInt16LE(this.useZip64 ? 45 : 20, 4);
  header.writeUInt16LE(0, 6);
  header.writeUInt16LE(0, 8);
  header.writeUInt32LE(dosTime, 10);
  header.writeUInt32LE(crc32, 14);
  if (this.useZip64) {
   header.writeUInt32LE(0xFFFFFFFF, 18);
   header.writeUInt32LE(0xFFFFFFFF, 22);
  } else {
   header.writeUInt32LE(compressedSize, 18);
   header.writeUInt32LE(uncompressedSize, 22);
  }
  header.writeUInt16LE(Buffer.byteLength(file.name, 'utf-8'), 26);
  header.writeUInt16LE(this.useZip64 ? 20 : 0, 28);
  const fileName = Buffer.from(file.name, 'utf-8');
  let extra = Buffer.alloc(0);
  if (this.useZip64) {
   extra = Buffer.alloc(20);
   extra.writeUInt16LE(0x0001, 0);
   extra.writeUInt16LE(16, 2);
   extra.writeBigUInt64LE(BigInt(uncompressedSize), 4);
   extra.writeBigUInt64LE(BigInt(compressedSize), 12);
  }
  return Buffer.concat([header, fileName, extra]);
 },
  
 _buildCentralDirectoryHeader(file, localHeaderOffset, offset) {
  const dosTime = this._getDosTime();
  const crc32 = this._crc32(file.content);
  const compressedSize = file.content.length;
  const uncompressedSize = file.content.length;
  const header = Buffer.alloc(46);
  header.writeUInt32LE(0x02014b50, 0);
  header.writeUInt16LE(this.useZip64 ? 45 : 20, 4);
  header.writeUInt16LE(this.useZip64 ? 45 : 20, 6);
  header.writeUInt16LE(0, 8);
  header.writeUInt16LE(0, 10);
  header.writeUInt32LE(dosTime, 12);
  header.writeUInt32LE(crc32, 16);
  if (this.useZip64) {
   header.writeUInt32LE(0xFFFFFFFF, 20);
   header.writeUInt32LE(0xFFFFFFFF, 24);
   header.writeUInt32LE(0xFFFFFFFF, 42);
  } else {
   header.writeUInt32LE(compressedSize, 20);
   header.writeUInt32LE(uncompressedSize, 24);
   header.writeUInt32LE(localHeaderOffset, 42);
  }
  header.writeUInt16LE(Buffer.byteLength(file.name, 'utf-8'), 28);
  header.writeUInt16LE(this.useZip64 ? 28 : 0, 30);
  header.writeUInt16LE(0, 32);
  header.writeUInt16LE(0, 34);
  header.writeUInt16LE(0, 36);
  header.writeUInt32LE(0, 38);
  const fileName = Buffer.from(file.name, 'utf-8');
  let extra = Buffer.alloc(0);
  if (this.useZip64) {
   extra = Buffer.alloc(28);
   extra.writeUInt16LE(0x0001, 0);
   extra.writeUInt16LE(24, 2);
   extra.writeBigUInt64LE(BigInt(uncompressedSize), 4);
   extra.writeBigUInt64LE(BigInt(compressedSize), 12);
   extra.writeBigUInt64LE(BigInt(localHeaderOffset), 20);
  }
  return Buffer.concat([header, fileName, extra]);
 },
  
 _buildEndOfCentralDirectory(numEntries, centralDirSize, centralDirOffset) {
  if (this.useZip64) {
   const zip64End = Buffer.alloc(56);
   zip64End.writeUInt32LE(0x06064b50, 0);
   zip64End.writeBigUInt64LE(BigInt(44), 4);
   zip64End.writeUInt16LE(45, 12);
   zip64End.writeUInt16LE(45, 14);
   zip64End.writeUInt32LE(0, 16);
   zip64End.writeUInt32LE(0, 20);
   zip64End.writeBigUInt64LE(BigInt(numEntries), 24);
   zip64End.writeBigUInt64LE(BigInt(numEntries), 32);
   zip64End.writeBigUInt64LE(BigInt(centralDirSize), 40);
   zip64End.writeBigUInt64LE(BigInt(centralDirOffset), 48);
   const zip64Locator = Buffer.alloc(20);
   zip64Locator.writeUInt32LE(0x07064b50, 0);
   zip64Locator.writeUInt32LE(0, 4);
   zip64Locator.writeBigUInt64LE(BigInt(centralDirOffset + centralDirSize), 8);
   zip64Locator.writeUInt32LE(1, 16);
   return Buffer.concat([zip64End, zip64Locator]);
  } else {
   const end = Buffer.alloc(22);
   end.writeUInt32LE(0x06054b50, 0);
   end.writeUInt16LE(0, 4);
   end.writeUInt16LE(0, 6);
   end.writeUInt16LE(numEntries, 8);
   end.writeUInt16LE(numEntries, 10);
   end.writeUInt32LE(centralDirSize, 12);
   end.writeUInt32LE(centralDirOffset, 16);
   end.writeUInt16LE(0, 20);
   return end;
  }
 },
  
 build() {
  const allBuffers = [];
  let offset = 0;
  const fileOffsets = [];
  for (const file of this.files) {
   const localHeader = this._buildLocalFileHeader(file, offset);
   fileOffsets.push(offset);
   allBuffers.push(localHeader);
   allBuffers.push(file.content);
   offset += localHeader.length + file.content.length;
  }
  const centralDirStart = offset;
  let centralDirSize = 0;
  for (let i = 0; i < this.files.length; i++) {
   const file = this.files[i];
   const centralDir = this._buildCentralDirectoryHeader(file, fileOffsets[i], offset);
   allBuffers.push(centralDir);
   centralDirSize += centralDir.length;
   offset += centralDir.length;
  }
  const endOfCentralDir = this._buildEndOfCentralDirectory(this.files.length, centralDirSize, centralDirStart);
  allBuffers.push(endOfCentralDir);
  return Buffer.concat(allBuffers);
 }
};

export const createZip = () => {
 const instance = Object.create(Zip);
 instance.files = [];
 instance.useZip64 = false;
 instance.totalSize = 0;
 return instance;
};

export const generateZip = async (opts) => {
 const { files = [], outputPath } = opts;
 const zip = createZip();
 if (Array.isArray(files)) {
  for (const file of files) {
   if (file.name && file.content) {
    zip.addFile(file.name, file.content);
   }
  }
 }
 const buffer = zip.build();
 await fs.promises.writeFile(outputPath, buffer);
};