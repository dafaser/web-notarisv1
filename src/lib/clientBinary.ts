import { zipSync, type Zippable } from 'fflate';
import { resolveUniqueZipEntryName, sanitizePdfFilename } from '../shared/domain';
import type { DocumentType } from '../shared/types';

export const CLIENT_MAX_STAMP_BYTES = 2 * 1024 * 1024; // 2 MiB
export const CLIENT_MAX_PDF_BYTES = 4 * 1024 * 1024; // 4 MiB

export interface InspectedClientImage {
  mimeType: 'image/png' | 'image/jpeg';
  width: number;
  height: number;
  sizeBytes: number;
  sha256: string;
}

export interface ClientArchiveEntry {
  type: DocumentType;
  letterNumber: string;
  bytes: Uint8Array;
}

export async function sha256HexFromUint8(bytes: Uint8Array): Promise<string> {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const digest = await globalThis.crypto.subtle.digest('SHA-256', copy.buffer);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function readUint16BE(bytes: Uint8Array, offset: number): number {
  return (bytes[offset] << 8) | bytes[offset + 1];
}

function readUint32BE(bytes: Uint8Array, offset: number): number {
  return (
    ((bytes[offset] << 24) >>> 0) +
    ((bytes[offset + 1] << 16) >>> 0) +
    ((bytes[offset + 2] << 8) >>> 0) +
    (bytes[offset + 3] >>> 0)
  );
}

function parsePngDimensions(bytes: Uint8Array): { width: number; height: number } | null {
  if (bytes.length < 24) return null;
  const sig = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  for (let i = 0; i < sig.length; i += 1) {
    if (bytes[i] !== sig[i]) return null;
  }
  // ASCII "IHDR" at offset 12..15
  if (
    bytes[12] !== 0x49 ||
    bytes[13] !== 0x48 ||
    bytes[14] !== 0x44 ||
    bytes[15] !== 0x52
  ) {
    return null;
  }
  const width = readUint32BE(bytes, 16);
  const height = readUint32BE(bytes, 20);
  if (width <= 0 || height <= 0 || width > 10000 || height > 10000) return null;
  return { width, height };
}

function parseJpegDimensions(bytes: Uint8Array): { width: number; height: number } | null {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) {
    return null;
  }
  let offset = 2;
  while (offset + 3 < bytes.length) {
    if (bytes[offset] !== 0xff) {
      offset += 1;
      continue;
    }
    while (offset < bytes.length && bytes[offset] === 0xff) {
      offset += 1;
    }
    if (offset >= bytes.length) break;
    const marker = bytes[offset];
    offset += 1;

    if (marker === 0xd9 || marker === 0xda) break;
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue;

    if (offset + 2 > bytes.length) break;
    const segmentLength = readUint16BE(bytes, offset);
    if (segmentLength < 2 || offset + segmentLength > bytes.length) break;

    const isSof =
      (marker >= 0xc0 && marker <= 0xc3) ||
      (marker >= 0xc5 && marker <= 0xc7) ||
      (marker >= 0xc9 && marker <= 0xcb) ||
      (marker >= 0xcd && marker <= 0xcf);

    if (isSof && segmentLength >= 7) {
      const height = readUint16BE(bytes, offset + 3);
      const width = readUint16BE(bytes, offset + 5);
      if (width > 0 && height > 0 && width <= 10000 && height <= 10000) {
        return { width, height };
      }
      return null;
    }
    offset += segmentLength;
  }
  return null;
}

export async function validateAndInspectImageBytes(
  bytes: Uint8Array,
): Promise<InspectedClientImage> {
  if (!bytes || bytes.length === 0) {
    throw new Error('Berkas stempel kosong.');
  }
  if (bytes.length > CLIENT_MAX_STAMP_BYTES) {
    throw new Error('Ukuran berkas stempel melebihi batas maksimum 2 MB.');
  }

  const pngDims = parsePngDimensions(bytes);
  if (pngDims) {
    return {
      mimeType: 'image/png',
      width: pngDims.width,
      height: pngDims.height,
      sizeBytes: bytes.length,
      sha256: await sha256HexFromUint8(bytes),
    };
  }

  const jpegDims = parseJpegDimensions(bytes);
  if (jpegDims) {
    return {
      mimeType: 'image/jpeg',
      width: jpegDims.width,
      height: jpegDims.height,
      sizeBytes: bytes.length,
      sha256: await sha256HexFromUint8(bytes),
    };
  }

  throw new Error('Format gambar tidak valid. Unggah berkas PNG atau JPG asli.');
}

function hasPdfMagicHeader(bytes: Uint8Array): boolean {
  // "%PDF-"
  return (
    bytes.length >= 5 &&
    bytes[0] === 0x25 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x44 &&
    bytes[3] === 0x46 &&
    bytes[4] === 0x2d
  );
}

export function buildArchiveZipBytes(entries: ClientArchiveEntry[]): Uint8Array {
  const usedPaths = new Set<string>();
  const zipFiles: Zippable = {};

  for (const entry of entries) {
    if (!hasPdfMagicHeader(entry.bytes)) {
      continue;
    }
    const folder: 'Invoice' | 'Kwitansi' =
      entry.type === 'INVOICE' ? 'Invoice' : 'Kwitansi';
    const baseFilename = sanitizePdfFilename(entry.type, entry.letterNumber);
    const entryName = resolveUniqueZipEntryName(folder, baseFilename, usedPaths);
    zipFiles[entryName] = [entry.bytes, { level: 6 }];
  }

  if (Object.keys(zipFiles).length === 0) {
    throw new Error('Tidak ada berkas PDF valid yang dapat dikemas ke dalam arsip ZIP.');
  }

  return zipSync(zipFiles, { level: 6 });
}
