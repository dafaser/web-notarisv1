import { ZipArchive } from 'archiver';
import express, { type NextFunction, type Request, type Response } from 'express';
import multer from 'multer';
import { z } from 'zod';
import {
  resolveUniqueZipEntryName,
  sanitizePdfFilename,
} from '../src/shared/domain';
import type { DocumentType } from '../src/shared/types';
import {
  MAX_PDF_BYTES,
  MAX_STAMP_BYTES,
  sha256Hex,
  validateAndInspectImageBuffer,
} from './binary';
import {
  loadFirebaseAppletConfig,
  verifyFirebaseIdToken,
  type VerifiedFirebaseUser,
} from './firebaseAuth';
import { generateDocumentPdfBuffer } from './pdfGenerator';

declare global {
  namespace Express {
    interface Request {
      firebaseUser?: VerifiedFirebaseUser;
    }
  }
}

export interface CreateApiAppOptions {
  verifyIdToken?: (token: string) => Promise<VerifiedFirebaseUser>;
}

const uploadStampMiddleware = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_STAMP_BYTES,
    files: 1,
  },
});

const pdfRenderSchema = z.object({
  type: z.enum(['INVOICE', 'KWITANSI']),
  letterNumber: z.string().max(100),
  clientName: z.string().max(200),
  recipientName: z.string().max(160),
  city: z.string().max(80),
  documentDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Format tanggal tidak valid.'),
  items: z
    .array(
      z.object({
        description: z.string().max(1000),
        amount: z.number().int().min(0),
      }),
    )
    .min(1)
    .max(200),
  terbilang: z.string().max(500),
  subject: z.string().max(1000),
  profile: z.object({
    fullName: z.string().max(160),
    titleRegion: z.string().max(200),
    skText: z.string().max(200),
    skNumber: z.string().max(120),
    city: z.string().max(80),
  }),
  banks: z
    .array(
      z.object({
        id: z.string().max(128),
        bankName: z.string().max(120),
        accountNumber: z.string().max(40),
        accountHolder: z.string().max(160),
      }),
    )
    .max(50),
  includeStamp: z.boolean(),
  stampBase64: z.string().max(3_200_000).nullable().optional(),
  stampDimensions: z
    .object({
      width: z.number().int().positive().max(10000),
      height: z.number().int().positive().max(10000),
    })
    .nullable()
    .optional(),
});

const archiveZipSchema = z.object({
  suggestedFilename: z.string().min(1).max(120),
  entries: z
    .array(
      z.object({
        type: z.enum(['INVOICE', 'KWITANSI']),
        letterNumber: z.string().min(1).max(100),
        pdfBase64: z.string().min(8).max(6_000_000),
      }),
    )
    .min(1)
    .max(300),
});

function sanitizeArchiveFilename(name: string): string {
  const cleaned = name
    .replace(/[^a-zA-Z0-9._\-]/g, '_')
    .replace(/\.+/g, '.')
    .replace(/^_+/, '')
    .slice(0, 100);
  if (!cleaned) return 'Arsip_Dokumen_Notaris.zip';
  return cleaned.toLowerCase().endsWith('.zip') ? cleaned : `${cleaned}.zip`;
}

function handleError(res: Response, err: unknown): void {
  if (err && typeof err === 'object' && 'code' in err && (err as { code?: string }).code === 'LIMIT_FILE_SIZE') {
    res.status(400).json({
      error: 'Ukuran berkas stempel melebihi batas maksimum 2 MB.',
      code: 'FILE_TOO_LARGE',
    });
    return;
  }

  if (err instanceof z.ZodError) {
    res.status(400).json({
      error: err.issues[0]?.message || 'Format data permintaan tidak valid.',
      code: 'VALIDATION_ERROR',
    });
    return;
  }

  if (err instanceof Error && err.message.startsWith('Ukuran PDF')) {
    res.status(400).json({
      error: err.message,
      code: 'PDF_TOO_LARGE',
    });
    return;
  }

  console.error('[InvoiceNotaris API Error]', err);
  res.status(500).json({
    error: 'Terjadi gangguan pada server saat memproses dokumen. Silakan coba lagi.',
    code: 'INTERNAL_SERVER_ERROR',
  });
}

export function createApiApp(options: CreateApiAppOptions = {}): express.Express {
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');

  // Basic security headers (never set X-Frame-Options so AI Studio iframe preview works)
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  const tokenVerifier = options.verifyIdToken ?? verifyFirebaseIdToken;

  const requireFirebaseAuth = async (
    req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> => {
    const authHeader = req.headers.authorization;
    if (typeof authHeader !== 'string' || !authHeader.startsWith('Bearer ')) {
      res.status(401).json({
        error: 'Sesi autentikasi Google diperlukan untuk mengakses layanan ini.',
        code: 'UNAUTHORIZED',
      });
      return;
    }

    const token = authHeader.slice('Bearer '.length).trim();
    if (!token) {
      res.status(401).json({
        error: 'Token autentikasi kosong. Silakan masuk kembali.',
        code: 'UNAUTHORIZED',
      });
      return;
    }

    try {
      req.firebaseUser = await tokenVerifier(token);
      next();
    } catch {
      res.status(401).json({
        error: 'Sesi Google tidak valid atau telah kedaluwarsa. Silakan masuk ulang.',
        code: 'INVALID_TOKEN',
      });
    }
  };

  // =========================================================================
  // HEALTH CHECK
  // =========================================================================

  app.get('/api/health', (_req, res) => {
    try {
      const cfg = loadFirebaseAppletConfig();
      res.setHeader('Cache-Control', 'no-store');
      res.json({
        ok: true,
        projectId: cfg.projectId,
        firestoreDatabaseId: cfg.firestoreDatabaseId,
      });
    } catch (err) {
      res.status(503).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Konfigurasi Firebase tidak tersedia.',
      });
    }
  });

  // =========================================================================
  // AUTHORITATIVE SERVER-SIDE A4 PDF RENDERER (Preview & Finalization)
  // =========================================================================

  app.post(
    '/api/pdf/render',
    requireFirebaseAuth,
    express.json({ limit: '6mb' }),
    async (req, res) => {
      try {
        const parsed = pdfRenderSchema.parse(req.body);

        let stampBuffer: Buffer | null = null;
        let stampDimensions = parsed.stampDimensions ?? null;

        if (parsed.includeStamp && parsed.stampBase64) {
          const rawBuf = Buffer.from(parsed.stampBase64, 'base64');
          try {
            const inspected = validateAndInspectImageBuffer(rawBuf);
            stampBuffer = rawBuf;
            stampDimensions = { width: inspected.width, height: inspected.height };
          } catch (imgErr) {
            res.status(400).json({
              error:
                imgErr instanceof Error
                  ? imgErr.message
                  : 'Berkas stempel tidak valid.',
              code: 'INVALID_STAMP',
            });
            return;
          }
        }

        const pdfBuffer = await generateDocumentPdfBuffer({
          type: parsed.type,
          letterNumber: parsed.letterNumber,
          clientName: parsed.clientName,
          recipientName: parsed.recipientName,
          city: parsed.city,
          documentDate: parsed.documentDate,
          items: parsed.items,
          terbilang: parsed.terbilang,
          subject: parsed.subject,
          profile: parsed.profile,
          banks: parsed.banks,
          includeStamp: parsed.includeStamp,
          stampBuffer,
          stampDimensions,
        });

        if (pdfBuffer.length > MAX_PDF_BYTES) {
          res.status(400).json({
            error: 'Ukuran berkas PDF melebihi batas maksimum 4 MB.',
            code: 'PDF_TOO_LARGE',
          });
          return;
        }

        const digest = sha256Hex(pdfBuffer);
        res.setHeader('Content-Type', 'application/pdf');
        res.setHeader('Content-Length', String(pdfBuffer.length));
        res.setHeader('X-PDF-SHA256', digest);
        res.setHeader('Cache-Control', 'private, no-store');
        res.send(pdfBuffer);
      } catch (err) {
        handleError(res, err);
      }
    },
  );

  // =========================================================================
  // SERVER-SIDE STAMP MAGIC-BYTE & DIMENSION VALIDATOR
  // =========================================================================

  app.post(
    '/api/stamp/validate',
    requireFirebaseAuth,
    (req, res, next) => {
      uploadStampMiddleware.single('stamp')(req, res, (err) => {
        if (err) {
          handleError(res, err);
          return;
        }
        next();
      });
    },
    (req, res) => {
      try {
        if (!req.file || !req.file.buffer) {
          res.status(400).json({
            error: 'Pilih berkas gambar stempel (PNG atau JPG) terlebih dahulu.',
            code: 'MISSING_FILE',
          });
          return;
        }

        let inspected;
        try {
          inspected = validateAndInspectImageBuffer(req.file.buffer);
        } catch (imgErr) {
          res.status(400).json({
            error:
              imgErr instanceof Error
                ? imgErr.message
                : 'Berkas gambar stempel tidak valid.',
            code: 'INVALID_STAMP_FILE',
          });
          return;
        }

        res.setHeader('Cache-Control', 'private, no-store');
        res.json({
          mimeType: inspected.mimeType,
          width: inspected.width,
          height: inspected.height,
          sizeBytes: inspected.sizeBytes,
          sha256: inspected.sha256,
          base64: req.file.buffer.toString('base64'),
        });
      } catch (err) {
        handleError(res, err);
      }
    },
  );

  // =========================================================================
  // STREAMING ZIP ARCHIVE PACKAGING (Invoice/ & Kwitansi/ folders)
  // =========================================================================

  app.post(
    '/api/archives/zip',
    requireFirebaseAuth,
    express.json({ limit: '60mb' }),
    async (req, res) => {
      try {
        const parsed = archiveZipSchema.parse(req.body);
        const safeFilename = sanitizeArchiveFilename(parsed.suggestedFilename);

        res.setHeader('Content-Type', 'application/zip');
        res.setHeader('Content-Disposition', `attachment; filename="${safeFilename}"`);
        res.setHeader('Cache-Control', 'private, no-store');

        const archive = new ZipArchive({ zlib: { level: 6 } });
        archive.on('error', (archiveErr: Error) => {
          console.error('[InvoiceNotaris ZIP Error]', archiveErr);
          if (!res.headersSent) {
            res.status(500).json({ error: 'Gagal menyusun arsip ZIP.' });
          } else {
            res.destroy(archiveErr);
          }
        });

        archive.pipe(res);

        const usedPaths = new Set<string>();
        for (const entry of parsed.entries) {
          const pdfBuffer = Buffer.from(entry.pdfBase64, 'base64');
          if (pdfBuffer.length < 5 || pdfBuffer.subarray(0, 5).toString('ascii') !== '%PDF-') {
            continue;
          }
          const folder: 'Invoice' | 'Kwitansi' =
            entry.type === 'INVOICE' ? 'Invoice' : 'Kwitansi';
          const baseFilename = sanitizePdfFilename(entry.type as DocumentType, entry.letterNumber);
          const entryName = resolveUniqueZipEntryName(folder, baseFilename, usedPaths);
          archive.append(pdfBuffer, { name: entryName });
        }

        await archive.finalize();
      } catch (err) {
        if (!res.headersSent) {
          handleError(res, err);
        } else {
          console.error('[InvoiceNotaris ZIP Stream Error]', err);
          res.end();
        }
      }
    },
  );

  // Catch unknown /api routes with JSON 404
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'Endpoint API tidak ditemukan.', code: 'API_NOT_FOUND' });
  });

  return app;
}
