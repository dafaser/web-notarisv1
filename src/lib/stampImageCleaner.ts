/**
 * Client-side stamp image sanitizer for PDF rendering.
 *
 * Automatically:
 * 1. Detects and erases isolated full-width horizontal (and full-height vertical)
 *    gray artifact lines (e.g. scan borders, form signature rules, screenshot hairlines)
 *    without touching curved red seals or black ink signatures.
 * 2. Turns near-white paper backgrounds transparent so faint JPEG speckles do not
 *    create visible rectangular edges on PDF paper.
 * 3. Tightly trims excess blank whitespace (and stray 1–3px isolated dust specks)
 *    so there is never an awkward vertical gap between "Hormat saya," and the stamp.
 */

export interface CleanedRgbaResult {
  data: Uint8ClampedArray;
  width: number;
  height: number;
  modified: boolean;
}

export interface PreparedCleanStamp {
  bytes: Uint8Array;
  width: number;
  height: number;
}

function isNeutralGrayLinePixel(r: number, g: number, b: number, a: number): boolean {
  if (a <= 24) return false;
  const maxC = Math.max(r, g, b);
  const minC = Math.min(r, g, b);
  // Neutral gray (low saturation) and visible (not pure white, not deep jet-black ink)
  return maxC - minC <= 22 && minC >= 70 && maxC <= 246;
}

function isDarkOrColoredInkPixel(r: number, g: number, b: number, a: number): boolean {
  if (a <= 28) return false;
  const maxC = Math.max(r, g, b);
  const minC = Math.min(r, g, b);
  // Either distinctly colored (e.g. red/blue seal) or darker than light paper noise
  return maxC - minC > 24 || minC < 236;
}

function isNearWhitePaperPixel(r: number, g: number, b: number, a: number): boolean {
  if (a <= 24) return true;
  const maxC = Math.max(r, g, b);
  const minC = Math.min(r, g, b);
  return minC >= 242 && maxC - minC <= 14;
}

/**
 * Pure RGBA pixel cleaner & auto-trimmer (environment-agnostic, fully unit-testable).
 */
export function cleanStampRgbaPixels(
  source: Uint8ClampedArray,
  width: number,
  height: number,
): CleanedRgbaResult {
  if (width < 12 || height < 12 || source.length < width * height * 4) {
    return { data: source, width, height, modified: false };
  }

  const buf = new Uint8ClampedArray(source);
  let modified = false;

  const clearPixel = (x: number, y: number) => {
    const idx = (y * width + x) * 4;
    if (buf[idx + 3] !== 0) {
      buf[idx] = 0;
      buf[idx + 1] = 0;
      buf[idx + 2] = 0;
      buf[idx + 3] = 0;
      modified = true;
    }
  };

  // 1. Inspect rows for isolated horizontal gray artifact lines (top 38% and bottom 22%)
  const topZoneEnd = Math.min(height - 1, Math.floor(height * 0.38));
  const bottomZoneStart = Math.max(0, Math.floor(height * 0.78));

  const rowHasDarkCount = (y: number): number => {
    if (y < 0 || y >= height) return 0;
    let count = 0;
    const rowOff = y * width * 4;
    for (let x = 0; x < width; x += 1) {
      const i = rowOff + x * 4;
      if (isDarkOrColoredInkPixel(buf[i], buf[i + 1], buf[i + 2], buf[i + 3])) {
        count += 1;
      }
    }
    return count;
  };

  const isHorizontalRuleRow = (y: number): boolean => {
    let grayCount = 0;
    let nonGrayInk = 0;
    let minX = width;
    let maxX = -1;
    const rowOff = y * width * 4;
    for (let x = 0; x < width; x += 1) {
      const i = rowOff + x * 4;
      const r = buf[i];
      const g = buf[i + 1];
      const b = buf[i + 2];
      const a = buf[i + 3];
      if (isNeutralGrayLinePixel(r, g, b, a)) {
        grayCount += 1;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
      } else if (isDarkOrColoredInkPixel(r, g, b, a)) {
        nonGrayInk += 1;
      }
    }
    const span = maxX >= minX ? maxX - minX + 1 : 0;
    // Matches straight horizontal border/form lines spanning most of the image width
    return (
      grayCount >= width * 0.5 &&
      span >= width * 0.55 &&
      nonGrayInk <= width * 0.14
    );
  };

  const eraseHorizontalArtifactBands = (yFrom: number, yTo: number) => {
    let y = yFrom;
    while (y <= yTo) {
      if (!isHorizontalRuleRow(y)) {
        y += 1;
        continue;
      }
      const bandStart = y;
      let bandEnd = y;
      while (bandEnd + 1 <= yTo && isHorizontalRuleRow(bandEnd + 1)) {
        bandEnd += 1;
      }
      const bandThickness = bandEnd - bandStart + 1;
      if (bandThickness <= 8) {
        // Check rows immediately outside the band: an artifact line has mostly blank space
        // on at least one side (above or below)
        let aboveDark = 0;
        let aboveRows = 0;
        for (let ay = Math.max(0, bandStart - 3); ay < bandStart; ay += 1) {
          aboveDark += rowHasDarkCount(ay);
          aboveRows += 1;
        }
        let belowDark = 0;
        let belowRows = 0;
        for (let by = bandEnd + 1; by <= Math.min(height - 1, bandEnd + 3); by += 1) {
          belowDark += rowHasDarkCount(by);
          belowRows += 1;
        }
        const aboveEmpty = aboveRows === 0 || aboveDark / aboveRows < width * 0.12;
        const belowEmpty = belowRows === 0 || belowDark / belowRows < width * 0.12;

        if (aboveEmpty || belowEmpty) {
          // Erase the line band plus 1px soft gray anti-aliased fringe if present
          const eraseStart = Math.max(0, bandStart - 1);
          const eraseEnd = Math.min(height - 1, bandEnd + 1);
          for (let ey = eraseStart; ey <= eraseEnd; ey += 1) {
            for (let x = 0; x < width; x += 1) {
              const i = (ey * width + x) * 4;
              const r = buf[i];
              const g = buf[i + 1];
              const b = buf[i + 2];
              const a = buf[i + 3];
              const isInsideCoreBand = ey >= bandStart && ey <= bandEnd;
              if (
                isInsideCoreBand ||
                isNeutralGrayLinePixel(r, g, b, a) ||
                isNearWhitePaperPixel(r, g, b, a)
              ) {
                // Only clear neutral gray/paper pixels on fringe rows so we never nick real ink
                if (!isInsideCoreBand && !isNeutralGrayLinePixel(r, g, b, a)) continue;
                clearPixel(x, ey);
              }
            }
          }
        }
      }
      y = bandEnd + 1;
    }
  };

  eraseHorizontalArtifactBands(0, topZoneEnd);
  eraseHorizontalArtifactBands(bottomZoneStart, height - 1);

  // 2. Also remove 1–3px dark/gray border hairlines along outermost vertical edges (left/right 12%)
  const isVerticalRuleCol = (x: number): boolean => {
    let grayCount = 0;
    let nonGrayInk = 0;
    for (let y = 0; y < height; y += 1) {
      const i = (y * width + x) * 4;
      const r = buf[i];
      const g = buf[i + 1];
      const b = buf[i + 2];
      const a = buf[i + 3];
      if (isNeutralGrayLinePixel(r, g, b, a)) grayCount += 1;
      else if (isDarkOrColoredInkPixel(r, g, b, a)) nonGrayInk += 1;
    }
    return grayCount >= height * 0.5 && nonGrayInk <= height * 0.14;
  };

  const leftZoneEnd = Math.min(width - 1, Math.floor(width * 0.12));
  const rightZoneStart = Math.max(0, Math.floor(width * 0.88));
  for (let x = 0; x <= leftZoneEnd; x += 1) {
    if (isVerticalRuleCol(x)) {
      for (let y = 0; y < height; y += 1) clearPixel(x, y);
    }
  }
  for (let x = rightZoneStart; x < width; x += 1) {
    if (isVerticalRuleCol(x)) {
      for (let y = 0; y < height; y += 1) clearPixel(x, y);
    }
  }

  // 3. Make near-white paper background transparent so JPEG background speckles never draw a box
  for (let y = 0; y < height; y += 1) {
    const rowOff = y * width * 4;
    for (let x = 0; x < width; x += 1) {
      const i = rowOff + x * 4;
      if (buf[i + 3] > 0 && isNearWhitePaperPixel(buf[i], buf[i + 1], buf[i + 2], buf[i + 3])) {
        buf[i] = 0;
        buf[i + 1] = 0;
        buf[i + 2] = 0;
        buf[i + 3] = 0;
        modified = true;
      }
    }
  }

  // 4. Connected-component analysis to filter out isolated stray dust specks (even 3x3–6x6
  // high-DPI specks in blank margins) while preserving 100% of real signature & seal strokes.
  const totalPx = width * height;
  const inkMask = new Uint8Array(totalPx);
  for (let y = 0; y < height; y += 1) {
    const rowOff = y * width * 4;
    const mOff = y * width;
    for (let x = 0; x < width; x += 1) {
      const i = rowOff + x * 4;
      if (isDarkOrColoredInkPixel(buf[i], buf[i + 1], buf[i + 2], buf[i + 3])) {
        inkMask[mOff + x] = 1;
      }
    }
  }

  interface InkComponent {
    count: number;
    minX: number;
    maxX: number;
    minY: number;
    maxY: number;
    pixels: number[];
  }

  const visited = new Uint8Array(totalPx);
  const queue = new Int32Array(totalPx);
  const components: InkComponent[] = [];
  let maxBlobCount = 0;

  for (let idx = 0; idx < totalPx; idx += 1) {
    if (!inkMask[idx] || visited[idx]) continue;

    let head = 0;
    let tail = 0;
    queue[tail++] = idx;
    visited[idx] = 1;

    let cMinX = width;
    let cMaxX = -1;
    let cMinY = height;
    let cMaxY = -1;
    const pixels: number[] = [];

    while (head < tail) {
      const cur = queue[head++];
      pixels.push(cur);
      const cx = cur % width;
      const cy = (cur - cx) / width;
      if (cx < cMinX) cMinX = cx;
      if (cx > cMaxX) cMaxX = cx;
      if (cy < cMinY) cMinY = cy;
      if (cy > cMaxY) cMaxY = cy;

      const ny0 = cy > 0 ? cy - 1 : 0;
      const ny1 = cy + 1 < height ? cy + 1 : height - 1;
      const nx0 = cx > 0 ? cx - 1 : 0;
      const nx1 = cx + 1 < width ? cx + 1 : width - 1;
      for (let ny = ny0; ny <= ny1; ny += 1) {
        const nRow = ny * width;
        for (let nx = nx0; nx <= nx1; nx += 1) {
          const nIdx = nRow + nx;
          if (inkMask[nIdx] && !visited[nIdx]) {
            visited[nIdx] = 1;
            queue[tail++] = nIdx;
          }
        }
      }
    }

    const count = pixels.length;
    if (count > maxBlobCount) maxBlobCount = count;
    components.push({ count, minX: cMinX, maxX: cMaxX, minY: cMinY, maxY: cMaxY, pixels });
  }

  if (components.length === 0) {
    return { data: buf, width, height, modified };
  }

  // Core components: substantial ink strokes/seals (never tiny stray scanner dust dots)
  const minMajorCount = Math.max(20, Math.floor(maxBlobCount * 0.005));
  const minMajorSpan = Math.max(10, Math.floor(Math.min(width, height) * 0.04));

  let coreMinX = width;
  let coreMinY = height;
  let coreMaxX = -1;
  let coreMaxY = -1;

  for (const comp of components) {
    const span = Math.max(comp.maxX - comp.minX + 1, comp.maxY - comp.minY + 1);
    if (comp.count >= minMajorCount || span >= minMajorSpan) {
      if (comp.minX < coreMinX) coreMinX = comp.minX;
      if (comp.maxX > coreMaxX) coreMaxX = comp.maxX;
      if (comp.minY < coreMinY) coreMinY = comp.minY;
      if (comp.maxY > coreMaxY) coreMaxY = comp.maxY;
    }
  }

  // Fallback if image only contains small dots/strokes
  if (coreMaxX < coreMinX || coreMaxY < coreMinY) {
    for (const comp of components) {
      if (comp.minX < coreMinX) coreMinX = comp.minX;
      if (comp.maxX > coreMaxX) coreMaxX = comp.maxX;
      if (comp.minY < coreMinY) coreMinY = comp.minY;
      if (comp.maxY > coreMaxY) coreMaxY = comp.maxY;
    }
  }

  // Keep smaller components (e.g. letter dots, punctuation) only if they lie close to the core
  // ink region; erase tiny isolated dust specks sitting far outside the stamp/signature body.
  const proximityPad = Math.max(8, Math.round(Math.min(width, height) * 0.035));
  let minX = coreMinX;
  let minY = coreMinY;
  let maxX = coreMaxX;
  let maxY = coreMaxY;

  for (const comp of components) {
    const span = Math.max(comp.maxX - comp.minX + 1, comp.maxY - comp.minY + 1);
    const isMajor = comp.count >= minMajorCount || span >= minMajorSpan;
    if (isMajor) continue;

    const isNearCore =
      comp.maxX >= coreMinX - proximityPad &&
      comp.minX <= coreMaxX + proximityPad &&
      comp.maxY >= coreMinY - proximityPad &&
      comp.minY <= coreMaxY + proximityPad;

    if (isNearCore) {
      if (comp.minX < minX) minX = comp.minX;
      if (comp.maxX > maxX) maxX = comp.maxX;
      if (comp.minY < minY) minY = comp.minY;
      if (comp.maxY > maxY) maxY = comp.maxY;
    } else {
      // Isolated dust speck outside stamp body — erase it cleanly
      for (const pIdx of comp.pixels) {
        const px = pIdx % width;
        const py = (pIdx - px) / width;
        clearPixel(px, py);
      }
    }
  }

  const pad = Math.min(4, Math.max(2, Math.round(Math.min(width, height) * 0.008)));
  const cropX = Math.max(0, minX - pad);
  const cropY = Math.max(0, minY - pad);
  const cropRight = Math.min(width - 1, maxX + pad);
  const cropBottom = Math.min(height - 1, maxY + pad);
  const cropW = cropRight - cropX + 1;
  const cropH = cropBottom - cropY + 1;

  if (cropW < 12 || cropH < 12) {
    return { data: buf, width, height, modified };
  }

  if (cropX === 0 && cropY === 0 && cropW === width && cropH === height) {
    return { data: buf, width, height, modified };
  }

  const cropped = new Uint8ClampedArray(cropW * cropH * 4);
  for (let row = 0; row < cropH; row += 1) {
    const srcStart = ((cropY + row) * width + cropX) * 4;
    const srcEnd = srcStart + cropW * 4;
    cropped.set(buf.subarray(srcStart, srcEnd), row * cropW * 4);
  }

  return {
    data: cropped,
    width: cropW,
    height: cropH,
    modified: true,
  };
}

const cleanedStampCache = new Map<string, PreparedCleanStamp>();

function computeQuickStampCacheKey(bytes: Uint8Array): string {
  const len = bytes.length;
  const samplePoints = [
    0,
    1,
    16,
    32,
    Math.floor(len * 0.25),
    Math.floor(len * 0.5),
    Math.floor(len * 0.75),
    Math.max(0, len - 16),
    Math.max(0, len - 1),
  ];
  let hash = len >>> 0;
  for (const idx of samplePoints) {
    if (idx >= 0 && idx < len) {
      hash = ((hash * 31) ^ bytes[idx]) >>> 0;
    }
  }
  return `${len}:${hash}`;
}

function detectMimeType(bytes: Uint8Array): 'image/png' | 'image/jpeg' | null {
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47
  ) {
    return 'image/png';
  }
  if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xd8) {
    return 'image/jpeg';
  }
  return null;
}

function loadHtmlImageFromBlob(blob: Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Gagal memuat gambar stempel.'));
    };
    img.src = url;
  });
}

/**
 * Browser-safe helper that cleans horizontal border artifacts and trims excess whitespace
 * from an uploaded stamp PNG/JPG before embedding it into a PDF.
 * Returns null in non-browser environments (e.g. Node.js unit tests) so callers cleanly fall back.
 */
export async function prepareCleanStampForPdf(
  bytes: Uint8Array,
): Promise<PreparedCleanStamp | null> {
  if (typeof document === 'undefined' || typeof Blob === 'undefined') {
    return null;
  }
  const mime = detectMimeType(bytes);
  if (!mime) return null;

  const cacheKey = computeQuickStampCacheKey(bytes);
  const cached = cleanedStampCache.get(cacheKey);
  if (cached) return cached;

  try {
    const copy = new Uint8Array(bytes.byteLength);
    copy.set(bytes);
    const blob = new Blob([copy.buffer], { type: mime });
    const img = await loadHtmlImageFromBlob(blob);
    const natW = img.naturalWidth || img.width;
    const natH = img.naturalHeight || img.height;
    if (natW < 12 || natH < 12) return null;

    const srcCanvas = document.createElement('canvas');
    srcCanvas.width = natW;
    srcCanvas.height = natH;
    const srcCtx = srcCanvas.getContext('2d', { willReadFrequently: true });
    if (!srcCtx) return null;

    srcCtx.clearRect(0, 0, natW, natH);
    srcCtx.drawImage(img, 0, 0, natW, natH);
    const imageData = srcCtx.getImageData(0, 0, natW, natH);

    const cleaned = cleanStampRgbaPixels(imageData.data, natW, natH);
    if (!cleaned.modified) {
      return null;
    }

    const outCanvas = document.createElement('canvas');
    outCanvas.width = cleaned.width;
    outCanvas.height = cleaned.height;
    const outCtx = outCanvas.getContext('2d');
    if (!outCtx) return null;

    const outData = outCtx.createImageData(cleaned.width, cleaned.height);
    outData.data.set(cleaned.data);
    outCtx.putImageData(outData, 0, 0);

    const outBlob = await new Promise<Blob | null>((resolve) =>
      outCanvas.toBlob((b) => resolve(b), 'image/png'),
    );
    if (!outBlob) return null;

    const outBytes = new Uint8Array(await outBlob.arrayBuffer());
    const result: PreparedCleanStamp = {
      bytes: outBytes,
      width: cleaned.width,
      height: cleaned.height,
    };

    if (cleanedStampCache.size > 16) {
      cleanedStampCache.clear();
    }
    cleanedStampCache.set(cacheKey, result);
    return result;
  } catch {
    return null;
  }
}
