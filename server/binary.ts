import crypto from 'node:crypto';

export const CHUNK_SIZE_BYTES = 400 * 1024; // 400 KiB safe chunk size per Firestore document
export const MAX_STAMP_BYTES = 2 * 1024 * 1024; // 2 MiB maximum stamp upload
export const MAX_PDF_BYTES = 4 * 1024 * 1024; // 4 MiB max PDF size to keep Firestore finalization tx well under 10 MiB limit

export interface BinaryChunk {
  index: number;
  data: Buffer;
}

export interface InspectedImage {
  mimeType: 'image/png' | 'image/jpeg';
  width: number;
  height: number;
  sizeBytes: number;
  sha256: string;
}

export function sha256Hex(buffer: Buffer | string): string {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

export function splitBufferIntoChunks(
  buffer: Buffer,
  chunkSize: number = CHUNK_SIZE_BYTES,
): BinaryChunk[] {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    throw new Error('Data biner kosong tidak dapat dipecah menjadi potongan.');
  }
  const chunks: BinaryChunk[] = [];
  let offset = 0;
  let index = 0;
  while (offset < buffer.length) {
    const end = Math.min(offset + chunkSize, buffer.length);
    chunks.push({
      index,
      data: Buffer.from(buffer.subarray(offset, end)),
    });
    offset = end;
    index += 1;
  }
  return chunks;
}

export function reassembleChunks(
  chunks: BinaryChunk[],
  expectedChunkCount?: number,
  expectedSizeBytes?: number,
): Buffer {
  const sorted = [...chunks].sort((a, b) => a.index - b.index);
  if (expectedChunkCount !== undefined && sorted.length !== expectedChunkCount) {
    throw new Error(
      `Jumlah potongan biner tidak lengkap (ditemukan ${sorted.length}, seharusnya ${expectedChunkCount}).`,
    );
  }
  for (let i = 0; i < sorted.length; i += 1) {
    if (sorted[i].index !== i) {
      throw new Error(`Urutan potongan biner tidak konsisten pada indeks ${i}.`);
    }
  }
  const combined = Buffer.concat(sorted.map((c) => c.data));
  if (expectedSizeBytes !== undefined && combined.length !== expectedSizeBytes) {
    throw new Error(
      `Ukuran file hasil rekonstruksi tidak sesuai (${combined.length} vs ${expectedSizeBytes} byte).`,
    );
  }
  return combined;
}

export function chunkIndexToDocId(index: number): string {
  return String(index).padStart(4, '0');
}

function parsePngDimensions(buffer: Buffer): { width: number; height: number } | null {
  // PNG signature: 89 50 4E 47 0D 0A 1A 0A, followed by IHDR chunk
  if (buffer.length < 24) return null;
  const sig = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  for (let i = 0; i < sig.length; i += 1) {
    if (buffer[i] !== sig[i]) return null;
  }
  const ihdr = buffer.subarray(12, 16).toString('ascii');
  if (ihdr !== 'IHDR') return null;
  const width = buffer.readUInt32BE(16);
  const height = buffer.readUInt32BE(20);
  if (width <= 0 || height <= 0 || width > 10000 || height > 10000) return null;
  return { width, height };
}

function parseJpegDimensions(buffer: Buffer): { width: number; height: number } | null {
  // JPEG SOI marker: FF D8
  if (buffer.length < 4 || buffer[0] !== 0xff || buffer[1] !== 0xd8) {
    return null;
  }
  let offset = 2;
  while (offset + 3 < buffer.length) {
    if (buffer[offset] !== 0xff) {
      offset += 1;
      continue;
    }
    while (offset < buffer.length && buffer[offset] === 0xff) {
      offset += 1;
    }
    if (offset >= buffer.length) break;
    const marker = buffer[offset];
    offset += 1;

    // Standalone markers without length
    if (marker === 0xd9 || marker === 0xda) break;
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue;

    if (offset + 2 > buffer.length) break;
    const segmentLength = buffer.readUInt16BE(offset);
    if (segmentLength < 2 || offset + segmentLength > buffer.length) break;

    // SOF0, SOF1, SOF2, SOF3, SOF5..SOF7, SOF9..SOF11, SOF13..SOF15
    const isSof =
      (marker >= 0xc0 && marker <= 0xc3) ||
      (marker >= 0xc5 && marker <= 0xc7) ||
      (marker >= 0xc9 && marker <= 0xcb) ||
      (marker >= 0xcd && marker <= 0xcf);

    if (isSof && segmentLength >= 7) {
      const height = buffer.readUInt16BE(offset + 3);
      const width = buffer.readUInt16BE(offset + 5);
      if (width > 0 && height > 0 && width <= 10000 && height <= 10000) {
        return { width, height };
      }
      return null;
    }
    offset += segmentLength;
  }
  return null;
}

export function validateAndInspectImageBuffer(buffer: Buffer): InspectedImage {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    throw new Error('Berkas stempel kosong.');
  }
  if (buffer.length > MAX_STAMP_BYTES) {
    throw new Error('Ukuran berkas stempel melebihi batas maksimum 2 MB.');
  }

  const pngDims = parsePngDimensions(buffer);
  if (pngDims) {
    return {
      mimeType: 'image/png',
      width: pngDims.width,
      height: pngDims.height,
      sizeBytes: buffer.length,
      sha256: sha256Hex(buffer),
    };
  }

  const jpegDims = parseJpegDimensions(buffer);
  if (jpegDims) {
    return {
      mimeType: 'image/jpeg',
      width: jpegDims.width,
      height: jpegDims.height,
      sizeBytes: buffer.length,
      sha256: sha256Hex(buffer),
    };
  }

  throw new Error('Format gambar tidak valid. Unggah berkas PNG atau JPG asli.');
}
