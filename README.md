# Invoice Notaris

Aplikasi web full-stack **Invoice Notaris** untuk kantor notaris di Indonesia. Dibangun dengan **React + TypeScript** di frontend, **Firebase Authentication (Google)** + **Cloud Firestore** dengan aturan keamanan per-pemilik, serta **Node.js + Express + PDFKit + Archiver** di backend untuk pembuatan PDF A4 resmi, validasi magic-byte stempel, dan pengemasan arsip ZIP.

Aplikasi ini berjalan sepenuhnya menggunakan logika bisnis deterministik tanpa ketergantungan pada Postgres, `DATABASE_URL`, maupun Gemini / API generatif.

---

## Ringkasan Fitur

- **Autentikasi Google & Isolasi Data Per Akun**: Masuk menggunakan akun Google melalui Firebase Authentication (`signInWithPopup`). Seluruh data (profil, penerima, rekening, stempel, dokumen, PDF tersimpan, dan agregat harian) tersimpan di bawah `/users/{uid}/...` dengan aturan keamanan `firestore.rules` yang mengisolasi penuh setiap pemilik akun.
- **Dasbor Dokumen & Ringkasan Akurat**: Menghitung total rupiah (bilangan bulat presisi) dan jumlah **Invoice Final** saja (mengecualikan Kwitansi dan Draft) untuk periode **Hari Ini**, **Minggu Ini (Senin–Minggu)**, dan **Bulan Ini** berdasarkan zona waktu `Asia/Jakarta` dengan rentang `[awal, akhir)` inklusif-eksklusif.
- **Arsip PDF & Unduhan ZIP Streaming**: Pilih periode **Bulanan** (`YYYY-MM`) atau **Mingguan** (tanggal acuan Senin–Minggu), pilih jenis (`Invoice & Kwitansi`, `Invoice`, `Kwitansi`), lihat jumlah file final, dan unduh arsip ZIP yang memisahkan berkas ke folder `Invoice/` dan `Kwitansi/`.
- **Pengaturan Lengkap**:
  - **Profil & Penerima**: Kop notaris, kota penerbitan, dan daftar penerima pembayaran ("Kepada") dengan pencegahan duplikat setelah normalisasi kapital & spasi.
  - **Rekening Pembayaran**: Tambah, edit, aktif/nonaktif, dukungan beberapa rekening bawaan sekaligus, serta penyimpanan nomor rekening sebagai teks agar angka nol di depan tidak hilang.
  - **Stempel**: Unggah PNG/JPG hingga 2 MB dengan validasi magic-byte di server, pratinjau, ganti, dan hapus.
- **Formulir, Draft, Pratinjau A4 & Finalisasi Atomik**:
  - Satu generator PDF server (`PDFKit`) terproteksi token Bearer Firebase untuk pratinjau langsung (debounced) dan berkas final.
  - Simpan Draft dengan ID stabil dan `version` (optimistic locking).
  - Finalisasi dalam satu transaksi atomik Firestore yang sekaligus mengunci keunikan nomor surat per akun (`finalLetterNumbers`), menyimpan PDF dalam potongan aman `400 KiB` (`pdfChunks`), menandai dokumen permanen (`FINAL`), dan memperbarui agregat harian (`dailyInvoiceAggregates`) tepat satu kali khusus Invoice.
  - Perubahan Profil, Rekening, atau Stempel sesudah finalisasi tidak mengubah PDF final lama.

---

## Konfigurasi Firebase

Aplikasi ini sudah terhubung langsung ke proyek Firebase melalui `firebase-applet-config.json` (database Cloud Firestore terkelola).

- **`firestore.rules`**: Aturan keamanan ketat yang membatasi seluruh pembacaan dan penulisan ke pemilik terautentikasi (`request.auth.uid == userId && request.auth.token.email_verified == true`), mengunci dokumen berstatus `FINAL` dan `pdfChunks` agar tidak dapat diubah/dihapus, serta menegakkan skema field dan integritas transaksi finalisasi.
- **`firebase-blueprint.json`**: Skema struktur entitas dan koleksi Cloud Firestore.
- **`firestore.indexes.json`**: Mengecualikan field biner `data` pada collection group `pdfChunks` dan `stampChunks` dari single-field indexing agar penyimpanan potongan 400 KiB tetap efisien.

---

## Skrip Pengembangan, Build, dan Pengujian

```bash
# Instal dependensi
npm install

# Jalankan mode pengembangan (Express + Vite pada port 3000)
npm run dev

# Pemeriksaan tipe TypeScript
npm run lint

# Pemeriksaan aturan keamanan Firestore dengan ESLint
npx eslint firestore.rules

# Build frontend untuk produksi
npm run build

# Jalankan mode produksi (memerlukan hasil npm run build)
npm start

# Jalankan seluruh pengujian otomatis (domain + API PDF/Stempel/ZIP)
npm test
```
