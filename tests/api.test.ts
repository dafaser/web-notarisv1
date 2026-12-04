import test from 'node:test';
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { createApiApp } from '../server/app';

function createValidTestPng(): Buffer {
  return Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
    'base64',
  );
}

async function startTestServer(options?: {
  validToken?: string;
  uid?: string;
}) {
  const validToken = options?.validToken ?? 'test-google-id-token';
  const uid = options?.uid ?? 'user-notaris-001';

  const app = createApiApp({
    verifyIdToken: async (token: string) => {
      if (token !== validToken) {
        throw new Error('Invalid token');
      }
      return {
        uid,
        email: 'notaris@example.com',
        displayName: 'Notaris Penguji',
        emailVerified: true,
      };
    },
  });

  const server = await new Promise<import('node:http').Server>((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const addr = server.address() as AddressInfo;
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  return {
    baseUrl,
    validToken,
    close: () =>
      new Promise<void>((resolve, reject) =>
        server.close((err) => (err ? reject(err) : resolve())),
      ),
  };
}

test('GET /api/health returns provisioned Firebase project metadata', async () => {
  const srv = await startTestServer();
  try {
    const res = await fetch(`${srv.baseUrl}/api/health`);
    assert.equal(res.status, 200);
    const body = (await res.json()) as { ok: boolean; projectId: string; firestoreDatabaseId: string };
    assert.equal(body.ok, true);
    assert.equal(typeof body.projectId, 'string');
    assert.ok(body.projectId.length > 0);
    assert.ok(body.firestoreDatabaseId.length > 0);
  } finally {
    await srv.close();
  }
});

test('Protected server routes reject missing or invalid Bearer tokens with 401', async () => {
  const srv = await startTestServer();
  try {
    const noAuth = await fetch(`${srv.baseUrl}/api/pdf/render`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    assert.equal(noAuth.status, 401);

    const badAuth = await fetch(`${srv.baseUrl}/api/pdf/render`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer invalid-token',
      },
      body: JSON.stringify({}),
    });
    assert.equal(badAuth.status, 401);

    const badZipAuth = await fetch(`${srv.baseUrl}/api/archives/zip`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer wrong',
      },
      body: JSON.stringify({}),
    });
    assert.equal(badZipAuth.status, 401);
  } finally {
    await srv.close();
  }
});

test('POST /api/stamp/validate inspects PNG magic bytes and rejects fake images', async () => {
  const srv = await startTestServer();
  try {
    const validForm = new FormData();
    const pngBytes = createValidTestPng();
    validForm.append('stamp', new Blob([new Uint8Array(pngBytes)], { type: 'image/png' }), 'stempel.png');

    const okRes = await fetch(`${srv.baseUrl}/api/stamp/validate`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${srv.validToken}` },
      body: validForm,
    });
    assert.equal(okRes.status, 200);
    const okJson = (await okRes.json()) as {
      mimeType: string;
      width: number;
      height: number;
      sizeBytes: number;
      sha256: string;
      base64: string;
    };
    assert.equal(okJson.mimeType, 'image/png');
    assert.equal(okJson.width, 1);
    assert.equal(okJson.height, 1);
    assert.equal(okJson.sizeBytes, pngBytes.length);
    assert.equal(okJson.sha256.length, 64);

    // Fake image with .png filename but plain text payload
    const fakeForm = new FormData();
    fakeForm.append('stamp', new Blob(['bukan gambar png'], { type: 'image/png' }), 'palsu.png');
    const badRes = await fetch(`${srv.baseUrl}/api/stamp/validate`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${srv.validToken}` },
      body: fakeForm,
    });
    assert.equal(badRes.status, 400);
  } finally {
    await srv.close();
  }
});

test('POST /api/pdf/render generates authoritative A4 PDF with SHA-256 header and stamp support', async () => {
  const srv = await startTestServer();
  try {
    const pngBase64 = createValidTestPng().toString('base64');
    const res = await fetch(`${srv.baseUrl}/api/pdf/render`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${srv.validToken}`,
      },
      body: JSON.stringify({
        type: 'INVOICE',
        letterNumber: '18/srt-inv/NAD/XI/2026',
        clientName: 'PT Nusantara Sejahtera',
        recipientName: 'Notaris Penguji, S.H., M.Kn.',
        city: 'Jakarta',
        documentDate: '2026-11-28',
        items: [
          { description: 'Pembuatan Akta Pendirian Perseroan Terbatas', amount: 3500000 },
          { description: 'Biaya PNBP Pengesahan Badan Hukum', amount: 1500000 },
        ],
        terbilang: 'Lima Juta Rupiah',
        subject: 'Biaya Akta Pendirian PT',
        profile: {
          fullName: 'Notaris Penguji, S.H., M.Kn.',
          titleRegion: 'Notaris Kota Administrasi Jakarta Selatan',
          skText: 'SK Menteri Hukum dan HAM RI',
          skNumber: 'AHU-00123.AH.02.01',
          city: 'Jakarta',
        },
        banks: [
          {
            id: 'bank-1',
            bankName: 'Bank Mandiri',
            accountNumber: '0012345678',
            accountHolder: 'Notaris Penguji, S.H., M.Kn.',
          },
        ],
        includeStamp: true,
        stampBase64: pngBase64,
        stampDimensions: { width: 1, height: 1 },
      }),
    });

    assert.equal(res.status, 200);
    assert.equal(res.headers.get('content-type'), 'application/pdf');
    const digestHeader = res.headers.get('x-pdf-sha256');
    assert.ok(digestHeader && /^[a-f0-9]{64}$/.test(digestHeader));

    const bytes = Buffer.from(await res.arrayBuffer());
    assert.equal(bytes.subarray(0, 5).toString('ascii'), '%PDF-');
    assert.ok(bytes.length > 1000);
  } finally {
    await srv.close();
  }
});

test('POST /api/archives/zip streams valid ZIP separating Invoice/ and Kwitansi/ and resolving collisions', async () => {
  const srv = await startTestServer();
  try {
    // Generate one real PDF to package into ZIP
    const pdfRes = await fetch(`${srv.baseUrl}/api/pdf/render`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${srv.validToken}`,
      },
      body: JSON.stringify({
        type: 'KWITANSI',
        letterNumber: '09/KWT/2026',
        clientName: 'Budi Santoso',
        recipientName: 'Notaris Penguji',
        city: 'Jakarta',
        documentDate: '2026-11-28',
        items: [{ description: 'Biaya Legalisasi Dokumen', amount: 750000 }],
        terbilang: 'Tujuh Ratus Lima Puluh Ribu Rupiah',
        subject: 'Legalisasi Dokumen',
        profile: {
          fullName: 'Notaris Penguji, S.H., M.Kn.',
          titleRegion: 'Notaris Jakarta',
          skText: '',
          skNumber: '',
          city: 'Jakarta',
        },
        banks: [],
        includeStamp: false,
      }),
    });
    const pdfBase64 = Buffer.from(await pdfRes.arrayBuffer()).toString('base64');

    const zipRes = await fetch(`${srv.baseUrl}/api/archives/zip`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${srv.validToken}`,
      },
      body: JSON.stringify({
        suggestedFilename: 'Arsip_Invoice-Kwitansi_2026-11.zip',
        entries: [
          { type: 'INVOICE', letterNumber: '18/INV/2026', pdfBase64 },
          { type: 'INVOICE', letterNumber: '18/INV/2026', pdfBase64 },
          { type: 'KWITANSI', letterNumber: '09/KWT/2026', pdfBase64 },
        ],
      }),
    });

    assert.equal(zipRes.status, 200);
    assert.equal(zipRes.headers.get('content-type'), 'application/zip');
    assert.match(
      zipRes.headers.get('content-disposition') || '',
      /Arsip_Invoice-Kwitansi_2026-11\.zip/,
    );

    const zipBytes = Buffer.from(await zipRes.arrayBuffer());
    // ZIP local file header magic bytes PK\x03\x04
    assert.equal(zipBytes.subarray(0, 4).toString('hex'), '504b0304');
    const zipText = zipBytes.toString('latin1');
    assert.ok(zipText.includes('Invoice/Invoice_18-INV-2026.pdf'));
    assert.ok(zipText.includes('Invoice/Invoice_18-INV-2026_(2).pdf'));
    assert.ok(zipText.includes('Kwitansi/Kwitansi_09-KWT-2026.pdf'));
  } finally {
    await srv.close();
  }
});
