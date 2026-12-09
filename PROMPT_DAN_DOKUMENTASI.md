# Dokumentasi Lengkap & Master Prompt — Invoice Notaris

Dokumen ini menjelaskan secara menyeluruh pengertian, desain visual (termasuk adegan 3D pada halaman masuk), alur fitur, logika bisnis, struktur database Cloud Firestore, mesin PDF/ZIP di sisi browser, serta konfigurasi deploy statis ke Netlify untuk aplikasi **Invoice Notaris**.

Disusun untuk dua kebutuhan sekaligus:
1. **Mudah dipahami orang lain / non-teknis** (pemilik kantor notaris, klien, atau anggota tim).
2. **Lengkap & presisi untuk AI / developer** agar dapat memahami, memelihara, atau membangun ulang seluruh aplikasi secara akurat (1:1).

---

## Bagian 1 — Pengertian & Tujuan Website

**Invoice Notaris** adalah aplikasi web administrasi penagihan dan bukti pembayaran resmi (*multi-tenant SaaS*) yang dirancang khusus untuk kantor **Notaris dan PPAT di Indonesia**.

### Masalah yang Diselesaikan
Di banyak kantor notaris, pembuatan tagihan (**Invoice**) dan tanda terima pembayaran (**Kwitansi**) masih dilakukan secara manual dengan menyalin dokumen teks berulang-ulang. Cara tersebut rentan menyebabkan:
- Kesalahan penulisan kop surat, nomor SK AHU, atau nomor rekening.
- Perhitungan total biaya yang keliru atau penomoran surat ganda.
- Dokumen lama ikut berubah ketika profil atau nomor rekening kantor diperbarui.
- Kesulitan merekap total tagihan harian/mingguan/bulanan berdasarkan zona waktu Indonesia Barat (WIB) serta kesulitan mengumpulkan file PDF berkala untuk laporan/arsip.

### Solusi Utama
1. **Satu Ruang Kerja Terisolasi per Akun**: Setiap kantor notaris masuk menggunakan *Username* & *Password* dan memiliki data terpisah total (profil, penerima, rekening bank, stempel, serta dokumen).
2. **Dua Status Dokumen yang Jelas (`Draft` vs `Final`)**:
   - **Draft**: Dapat disimpan sementara, diedit berkali-kali, atau dihapus.
   - **Final**: Dikunci permanen (*immutable*), memiliki PDF A4 resmi yang disimpan sebagai byte asli + hash SHA-256, mencegah nomor surat ganda, dan membekukan data profil/rekening/stempel saat itu (`frozenSnapshot`).
3. **100% Berjalan di Browser + Firebase (Cocok untuk Deploy Statis Netlify)**: Pembuatan PDF A4, pratinjau kanvas interaktif, validasi gambar stempel, hingga pengemasan arsip ZIP bulanan/mingguan berjalan langsung di browser tanpa server backend khusus.

---

## Bagian 2 — Konsep Desain, Identitas Visual & Animasi 3D

### 2.1 Palet Warna Resmi
| Peran Elemen | Kode Warna Hex | Keterangan Penggunaan |
| :--- | :--- | :--- |
| Latar Utama Ruang Kerja | `#F3F6F9` | Abu-abu kebiruan sejuk agar nyaman dipakai bekerja lama |
| Permukaan Kartu & Modal | `#FFFFFF` | Kontras bersih dengan batas halus (`border-slate-200/90`) |
| Tinta Utama (*Navy Ink*) | `#172A3A` | Judul, teks isi, avatar kop, latar bilah atas |
| Aksen Utama (*Deep Notary Teal*) | `#12695E` | Tombol aksi utama, tab aktif, fokus cincin (`hover: #0E544B`) |
| Latar Adegan 3D Login | `#0B1F2A` | Obsidian gelap kebiruan agar elemen emas & teal menonjol |
| Banner Gradasi Dasbor | `#172A3A → #14464A → #12695E` | Sudut `135deg` dengan hiasan lingkaran konsentris putih samar (`opacity 0.14`) |
| Badge Status **Final** | Teks `#0E6245` / Latar `#E6F6F0` | Menandakan dokumen telah sah & terkunci |
| Badge Status **Draft** | Teks `#9A5B06` / Latar `#FEF5E7` | Menandakan konsep yang masih bisa diubah |
| Status Galat / Hapus | Teks `#991B1B` / Latar `#FEF2F2` | Pesan validasi dan konfirmasi penghapusan |

### 2.2 Tipografi
- **Antarmuka Pengguna (`--font-sans`)**: `"Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif`.
- **Dokumen Resmi PDF (`pdf-lib` StandardFonts)**: `TimesRoman`, `TimesRomanBold`, dan `TimesRomanItalic` (tipografi serif legal formal).
- **Angka Keuangan & Tanggal**: Wajib memakai `.tabular-nums` (`font-variant-numeric: tabular-nums`) agar digit nominal Rupiah dan tanggal sejajar vertikal dengan rapi.
- **Nomor Rekening**: Menggunakan `font-mono tabular-nums` dan disimpan sebagai `string` agar angka nol di depan tidak hilang.

### 2.3 Tata Letak & Responsivitas
- **Desktop (`lg` ke atas)**:
  - **Sidebar Kiri Tetap (`236px`)**: Logo *Invoice Notaris* + ikon timbangan (`Scale`), 3 menu utama (**Dasbor Dokumen**, **Buat Dokumen**, **Pengaturan**), serta tombol **Keluar** di bagian bawah.
  - **Header Atas Lengket (`sticky top-0`)**: Menampilkan judul halaman aktif di kiri serta nama lengkap notaris (atau `displayName`) + `@username` + inisial avatar di kanan.
- **Mobile (`< lg`)**:
  - Header ringkas di atas dan **bilah navigasi bawah tetap (*bottom bar*)** dengan 4 tombol sejajar (Dasbor, Buat, Pengaturan, Keluar) berukuran tinggi minimal `48px` agar mudah disentuh.

### 2.4 Spesifikasi Adegan 3D Halaman Masuk (`NotaryAuthScene3D.tsx`)
Halaman awal terbagi menjadi **panel kiri (7 kolom desktop / hero atas `320–360px` mobile)** berisi kanvas WebGL Three.js interaktif dan **panel kanan (5 kolom desktop)** berisi kartu formulir sederhana.

**Detail Komposisi 3D (`Three.js` PBR)**:
- **Lingkungan & Pencahayaan**:
  - Latar `#0B1F2A` + `FogExp2(0x0b1f2a, 0.045)`, tone mapping `ACESFilmicToneMapping` (`exposure: 1.15`).
  - Pantulan Studio PMREM menggunakan `RoomEnvironment`.
  - Pencahayaan 3-titik: `HemisphereLight` teal-gelap (`0x8de0d6` / `0x091620`), `DirectionalLight` emas hangat berbayangan (`0xfff1d6`), `PointLight` *rim* emerald (`0x28c7b0`), dan `PointLight` *fill* emas (`0xe8b95a`).
- **Objek Patung Utama (*Hero Sculpture*)**:
  1. **Medali Stempel Notaris**: Badan bertingkat dari `LatheGeometry` emas sikat (`brushedGoldMat`, `metalness: 0.92`, `roughness: 0.18`, `clearcoat: 0.45`), 12 gigi radial di pinggir, cincin kerah perunggu gelap, serta wajah depan-belakang bertekstur kanvas prosedural *guilloché* emerald-emas dengan ikon timbangan (`512×512`).
  2. **3 Cincin Giroskopik Orbit**: Cincin luar (emas + 2 bola platinum), cincin tengah (teal satin + 2 oktahedron emas), dan cincin tipis terluar (platinum) yang berotasi multi-sumbu saling berlawanan arah secara halus.
  3. **Mahkota Timbangan Keadilan**: Tiang vertikal + palang horizontal di atas medali dengan dua piringan `LatheGeometry` yang berayun seperti bandul lembut dan tetap menjaga posisi horisontalnya.
  4. **3 Lembaran Akta Mengorbit (*Document Folios*)**: Balok tipis bertepi emas dengan tekstur dokumen legal mini mengilap yang mengorbit di jalur elips miring.
  5. **Pedestal & Bayangan Kontak**: Piringan obsidian di bawah dengan bingkai torus emas serta `CanvasTexture` bayangan radial lembut yang bernapas seirama gerakan melayang.
  6. **48 Partikel Cahaya (`InstancedMesh`)**: Oktahedron mini emas & mint bergerak spiral ke atas secara berulang.
- **Interaktivitas & Performa Adaptif**:
  - **Paralaks Kursor Halus**: Pergerakan pointer dihaluskan memakai `THREE.MathUtils.damp` untuk menggerakkan kamera dan orientasi patung tanpa terasa kaku.
  - **Deteksi WebGL Perangkat Lunak**: Bila terdeteksi *SwiftShader/llvmpipe/softpipe*, bayangan real-time & MSAA dimatikan, `pixelRatio` disetel `1`, dan loop memakai `fenceSync` (`afterDraw`) agar frame tidak menumpuk dan UI tetap responsif.

---

## Bagian 3 — Alur Pengguna & Fitur Lengkap

### 3.1 Halaman Autentikasi (Masuk / Daftar)
- Hanya memiliki 2 tab mode (**Masuk** / **Daftar**) dan **2 kolom saja**:
  - **Username**: `3–40` karakter (`[a-zA-Z0-9._-]`), contoh `notaris.indramayu`.
  - **Password**: minimal `6` karakter, dilengkapi tombol toggle lihat/sembunyikan (*Eye/EyeOff*).
- Tidak ada formulir kompleks atau unggah foto pada login.
- Bila penyedia *Email/Password* belum diaktifkan di Firebase Console (`EMAIL_PASSWORD_DISABLED`), sistem menampilkan kotak panduan langkah aktivasi beserta tautan langsung ke halaman *Sign-in Method* proyek Firebase terkait.

### 3.2 Dasbor Dokumen (`DashboardPage.tsx`)
1. **Banner Sambutan**: Menampilkan tanggal lengkap Indonesia hari ini dalam **WIB** + tombol **Buat Dokumen**.
2. **3 Kartu Ringkasan Nominal (KPI)**:
   - **Hari Ini** (tanggal WIB berjalan)
   - **Minggu Ini** (rentang Senin – Minggu)
   - **Bulan Ini** (tanggal 1 hingga akhir bulan kalender)
   - *Aturan Mutlak*: Hanya menghitung dokumen berstatus **FINAL** dan berjenis **INVOICE** (Draft dan Kwitansi tidak ikut dijumlahkan).
3. **Kartu Arsip PDF & Unduhan ZIP Massal**:
   - Mode periode: **Bulanan** (`<input type="month">`) atau **Mingguan** (`<input type="date">` otomatis dihitung Senin–Minggu).
   - Filter jenis dokumen: **Invoice & Kwitansi**, **Invoice saja**, atau **Kwitansi saja**.
   - Menampilkan jumlah PDF final yang cocok + rentang tanggalnya, lalu tombol **Unduh ZIP** dengan indikator progres ukuran byte.
4. **Daftar Dokumen**:
   - Pencarian instan (*debounced*) berdasarkan nomor surat, nama klien, penerima, atau perihal.
   - Filter **Status** (`Semua` / `Final` / `Draft`) dan **Jenis** (`Semua` / `Invoice` / `Kwitansi`).
   - Tampilan **Tabel** pada desktop/tablet dan **Kartu** pada ponsel.
   - Aksi Draft: *Lanjutkan* atau *Hapus* (dengan konfirmasi 2-langkah).
   - Aksi Final: *Lihat* (mode baca-saja) atau *Unduh PDF*.

### 3.3 Editor Dokumen & Pratinjau A4 Langsung (`DocumentEditorPage.tsx`)
- **Tata Letak Desktop**: Kiri = Formulir; Kanan = Pratinjau A4 PDF kanvas lengket (*sticky*) yang otomatis diperbarui dengan *debounce* `380ms`.
- **Tata Letak Mobile**: Switcher tab **Formulir Dokumen** / **Pratinjau A4** plus tombol aksi simpan yang tetap mudah diakses.
- **Perbedaan Jenis Dokumen**:
  - **INVOICE**: Label klien = `Ditagihkan Kepada`, label penerima = `Penerima Pembayaran`, **wajib memilih minimal 1 rekening pembayaran aktif** saat finalisasi.
  - **KWITANSI**: Label klien = `Telah Terima Dari`, label penerima = `Kepada`, rekening pembayaran bersifat **opsional**.
- **Komponen Formulir**:
  - `RecipientCombobox`: Pencarian daftar penerima tersimpan, navigasi keyboard (`ArrowUp/Down/Enter/Escape`), tombol pintas **Gunakan Nama Profil**, dan tombol cepat **+ Simpan ke Daftar** bila nama belum terdaftar.
  - **Rincian Biaya Dinamis**: Tambah/hapus baris (minimal 1 baris), input nominal dengan pemisah ribuan otomatis titik (`2.000.000`) tanpa desimal, serta penghitung **Total Biaya** otomatis.
  - **Terbilang & Perihal**: Wajib diisi manual oleh pengguna (tanpa auto-generate AI), tersedia tombol bantu **Salin dari Keterangan** baris pertama untuk kolom Perihal.
  - **Rekening Pembayaran**: Daftar centang dari rekening berstatus `Aktif` (rekening `Bawaan` tercentang otomatis untuk dokumen baru).
  - **Sertakan Stempel**: Centang aktif bila kantor sudah mengunggah stempel di Pengaturan.
- **Mode Konfirmasi Finalisasi & Mode Baca-Saja**:
  - Klik **Simpan Final** memvalidasi seluruh kolom wajib → membuka dialog konfirmasi beserta pratinjau A4 dan peringatan bahwa dokumen akan terkunci permanen → menekan **Ya, Finalisasi Permanen** menjalankan pembuatan PDF & transaksi atomik.
  - Jika dokumen sudah `FINAL`, halaman berubah menjadi tampilan baca-saja menampilkan metadata beku (*frozen snapshot*), ukuran & jumlah potongan PDF, pratinjau PDF asli dari Firestore, dan tombol **Unduh PDF**.

### 3.4 Pengaturan Kantor (`SettingsPage.tsx`)
Terdiri dari 3 tab:
1. **Profil & Penerima**:
   - Form Kop Surat: Nama Lengkap + Gelar (`fullName` wajib), Jabatan/Wilayah Kerja (`titleRegion`), Teks SK (`skText`), Nomor SK (`skNumber`), Kota Penerbitan default (`city` wajib).
   - Manajemen Buku Alamat Penerima (`Kepada`): tambah dengan deduplikasi huruf besar/kecil & spasi, serta hapus penerima.
2. **Rekening Pembayaran**:
   - Tambah / edit rekening (`bankName`, `accountNumber` 4–40 karakter disimpan sebagai teks, `accountHolder`, status `Bawaan`).
   - Rekening tidak pernah dihapus permanen (*soft-deactivate* lewat tombol **Nonaktifkan / Aktifkan**) agar integritas riwayat tetap terjaga; saat dinonaktifkan, status bawaan otomatis dilepas.
3. **Stempel**:
   - Unggah gambar PNG (disarankan transparan) atau JPEG maksimal **2 MB**.
   - Menampilkan pratinjau gambar, format (`PNG`/`JPEG`), resolusi piksel (`width × height`), dan ukuran berkas. Dapat diganti atau dihapus (dokumen Final lama tetap menyimpan stempel saat finalisasi).

---

## Bagian 4 — Logika Bisnis, Validasi, Mesin PDF & ZIP Browser

### 4.1 Zona Waktu WIB (`Asia/Jakarta`) & Aturan Mata Uang
- Seluruh penentuan tanggal "Hari Ini", batas minggu **Senin–Minggu** (`[mondayIso, nextMondayIso)`), dan bulan kalender (`[YYYY-MM-01, nextMonth-01)`) dihitung menggunakan zona waktu `Asia/Jakarta` dan interval setengah terbuka `[startDate, endDateExclusive)`.
- Seluruh nominal biaya harus berupa **bilangan bulat positif Rupiah** (*safe integer* `> 0` pada finalisasi), diformat sebagai `Rp1.250.000` (tanpa `,00` atau desimal).

### 4.2 Pemetaan Username ke Firebase Auth
- Agar pengguna cukup mengetik **Username + Password** tanpa alamat email, sistem menormalisasi username (`trim().toLowerCase()`) lalu mengubahnya secara deterministik menjadi email sintetis:
  `<username_normal>@akun.invoicenotaris.id`
- Password ditangani penuh oleh **Firebase Authentication** dan **tidak pernah disimpan** di Firestore.

### 4.3 Siklus Hidup Dokumen & Concurrency
1. **Simpan Draft (`saveDraft`)**:
   - Menggunakan transaksi Firestore dengan pengecekan `expectedVersion`.
   - Jika draft sudah diubah dari tab/perangkat lain (`expectedVersion !== currentVersion`), transaksi menolak dengan kode `VERSION_CONFLICT` dan tombol *Muat Ulang Draft Terbaru* muncul.
   - Setiap penyimpanan draft menaikkan `version = existing.version + 1`.
2. **Finalisasi Dokumen (`finalizeDocument`)**:
   - Validasi ketat semua field wajib + ketersediaan rekening aktif (untuk Invoice) + keberadaan stempel bila dicentang.
   - Cek duplikasi nomor surat melalui kunci SHA-256 terpotong (`48` karakter hex) dari `normalizedLetterNumber` (`trim`, spasi tunggal, huruf kapital).
   - **Langkah 1 — Render PDF A4 Resmi Dulu**: PDF digenerate di memori (`pdf-lib`). Jika gagal atau ukuran melebihi `4 MiB`, draft tetap aman tidak tersentuh.
   - **Langkah 2 — Hash & Pecah Chunk**: Hitung SHA-256 PDF, lalu pecah menjadi potongan biner maksimal **`400 KiB`** (`0000`, `0001`, dst.) agar aman di bawah batas dokumen Firestore `1 MiB`.
   - **Langkah 3 — Satu Transaksi Atomik Firestore (`runTransaction`)**:
     - Pastikan dokumen belum `FINAL` dan `finalLetterNumbers/{letterKey}` belum ada.
     - Tulis kunci unik `finalLetterNumbers/{letterKey}`.
     - Tulis seluruh `pdfChunks/*`.
     - Jika jenis = `INVOICE`, tambah `totalAmount` dan naikkan `invoiceCount + 1` pada `dailyInvoiceAggregates/{documentDate}`.
     - Perbarui dokumen menjadi `status: 'FINAL'` beserta `frozenSnapshot` (salinan beku profil, rekening terpilih, status stempel & SHA-256 stempel).

### 4.4 Mesin Generator PDF A4 (`clientPdfGenerator.ts`) & Pratinjau (`PdfCanvasPreview.tsx`)
Menggunakan **`pdf-lib`** sepenuhnya di browser:
- **Ukuran Kertas & Margin**: Potret A4 (`595.28 × 841.89 pt`), margin kiri/kanan `56 pt`, atas `48 pt`, bawah `50 pt` (`CONTENT_WIDTH = 483.28 pt`).
- **Sanitasi WinAnsi**: Mengonversi tanda kutip pintar Word/WhatsApp (`‘ ’ “ ”`), en/em-dash (`– —`), elipsis (`…`), spasi non-breaking, dan tab menjadi karakter WinAnsi aman sebelum menggambar teks `StandardFonts.TimesRoman`.
- **Struktur Halaman PDF**:
  1. **Kop Notaris (Rata Tengah)**:
     - Nama lengkap kapital tebal (`14 pt`).
     - Jabatan & wilayah (`10.5 pt`).
     - Narasi SK & Nomor SK (`9.5 pt`): fungsi `splitLetterheadSkLines(skText, skNumber)` otomatis memisahkan teks yang mengandung `NOMOR:` / `NO.` menjadi 2 baris terpisah agar **Nomor: AHU-...** selalu turun di bawah teks SK dan tidak kepanjangan ke pinggir halaman.
  2. **Garis Pemisah Ganda** (tebal `1.6 pt` & tipis `0.5 pt`) + Judul besar (`INVOICE` atau `KWITANSI`, `14 pt`) + `Nomor : ...`.
  3. **Identitas Klien & Penerima**: 2 baris label + titik dua + nilai.
  4. **Tabel Rincian (`No.` `36 pt` | `Keterangan` | `Biaya` `128 pt`)**:
     - Latar header `#F3F4F6`, teks multi-baris otomatis terbungkus (*word-wrap* dan *hard-wrap* token panjang), dan **otomatis mengulang header tabel** bila baris berlanjut ke halaman berikutnya (*page break*).
  5. **Baris Total + Terbilang + Perihal**: Nilai `Total` rata kanan tebal, `Terbilang` dicetak miring (*italic*), dan `Perihal` dicetak normal.
  6. **Daftar Rekening Pembayaran** *(bila ada rekening dipilih)*: Judul `"Pembayaran melalui transfer ke"` diikuti nomor urut (bila > 1), nama bank, nomor rekening, dan `"atas nama ..."`.
  7. **Blok Tanda Tangan & Stempel (Sisi Kanan Bawah, Lebar `230 pt`)**:
     - Dijaga dalam satu blok utuh (pindah ke halaman baru bersama jika tidak muat).
     - Baris tempat & tanggal (`Kota, DD Bulan YYYY`).
     - **Area Stempel Proporsional Besar**: Bila stempel disertakan, tinggi ruang stempel adalah `112 pt` (`76 pt` bila tanpa stempel) dengan batas skala maksimal **`198 × 104 pt`** (menjaga rasio aspek asli tanpa memotong atau menabrak nama terang di bawahnya).
     - **Nama Terang Penandatangan**: Tebal `10.5 pt` rata tengah bergaris bawah.
- **Pratinjau Kanvas**: Menggunakan **`pdfjs-dist`** dengan worker lokal (`pdf.worker.min.mjs?url`) yang merender setiap halaman PDF menjadi `<canvas>` beresolusi tinggi (`devicePixelRatio <= 2`).

### 4.5 Validasi Gambar Stempel & Pengemas Arsip ZIP (`clientBinary.ts`)
- **Validasi Biner Stempel (Magic-Byte + Dimensi Asli)**:
  - Bukan sekadar mengecek ekstensi file, tetapi membaca header biner langsung:
    - **PNG**: Signature 8-byte `\x89PNG\r\n\x1a\n` + chunk `IHDR` untuk membaca lebar & tinggi asli.
    - **JPEG**: Marker `0xFFD8` + traversal segmen `SOF0..SOF15` untuk membaca lebar & tinggi asli.
  - Menolak gambar kosong, > `2 MiB`, atau dimensi `> 10.000 px`, lalu menghitung SHA-256 dan memecahnya menjadi chunk `400 KiB`.
- **Arsip ZIP (`fflate` `zipSync`, level kompresi 6)**:
  - Memverifikasi tiap berkas memiliki header `%PDF-`.
  - Mengelompokkan file ke dalam dua folder rapi: `Invoice/` dan `Kwitansi/`.
  - Membersihkan karakter ilegal pada nomor surat menjadi nama file aman (`Invoice_<Nomor>.pdf` / `Kwitansi_<Nomor>.pdf`).
  - Menyelesaikan tabrakan nama file duplikat dengan akhiran berurutan `_(2)`, `_(3)`, dst.

---

## Bagian 5 — Skema Cloud Firestore, Security Rules & Deploy Netlify

### 5.1 Struktur Koleksi Firestore
Proyek Firebase: `premium-catalyst-j7854` · Database ID: `ai-studio-invoicenotaris-618afa73-0b80-4b07-ada2-51ecfc1d8672`.

Semua data berada di bawah dokumen pemilik akun `/users/{userId}`:
- `/users/{userId}` (`UserAccount`): `ownerId`, `email`, `displayName`, `createdAt`, `updatedAt`.
- `/users/{userId}/profile/default` (`NotaryProfile`): `fullName`, `titleRegion`, `skText`, `skNumber`, `city`, `updatedAt`.
- `/users/{userId}/stampMeta/default` (`StampMetadata`): `mimeType`, `sizeBytes`, `chunkCount`, `width`, `height`, `sha256`, `updatedAt`.
- `/users/{userId}/stampChunks/{chunkId}` (`BinaryChunk`): `index`, `data` (`Bytes <= 400 KiB`), `createdAt`.
- `/users/{userId}/recipients/{recipientId}` (`Recipient`): `id` (32 char SHA-256 `normalizedName`), `name`, `normalizedName`.
- `/users/{userId}/bankAccounts/{bankId}` (`BankAccount`): `bankName`, `accountNumber` (teks), `accountHolder`, `isDefault`, `isActive`.
- `/users/{userId}/documents/{docId}` (`NotaryDocument`): metadata dokumen, `items`, `totalAmount`, `status` (`DRAFT`/`FINAL`), `version`, `letterNumberKey`, `frozenSnapshot`, `pdfSizeBytes`, `pdfChunkCount`, `pdfSha256`, `finalizedAt`.
- `/users/{userId}/documents/{docId}/pdfChunks/{chunkId}` (`BinaryChunk`): potongan biner PDF permanen.
- `/users/{userId}/finalLetterNumbers/{letterKey}` (`FinalLetterNumberLock`): kunci keunikan nomor surat final.
- `/users/{userId}/dailyInvoiceAggregates/{dateKey}` (`DailyInvoiceAggregate`): agregat harian (`totalAmount`, `invoiceCount`) per tanggal `YYYY-MM-DD`.

### 5.2 Ringkasan Aturan Keamanan (`firestore.rules`)
- **Default Deny**: Semua jalur selain yang diizinkan eksplisit ditolak.
- **Kepemilikan Ketat (`isOwner`)**: Pengguna harus login dengan provider `password` (atau email terverifikasi) dan `request.auth.uid == userId`.
- **Dokumen Final Permanen (`Immutable`)**:
  - `documents/{docId}` hanya boleh `update` atau `delete` jika `existing().status == 'DRAFT'`.
  - Setiap update draft harus menaikkan `version == existing().version + 1`.
  - Finalisasi wajib membuktikan keberadaan atomik (`existsAfter`) untuk kunci nomor surat `finalLetterNumbers`, potongan PDF pertama `pdfChunks/0000`, serta `dailyInvoiceAggregates` (bila jenis `INVOICE`).
- **`pdfChunks` & `finalLetterNumbers`**: Hanya boleh `create`, dilarang keras `update` dan `delete`.
- **`bankAccounts`**: Dilarang `delete` (hanya boleh nonaktifkan).

### 5.3 Arsitektur Deploy Statis GitHub → Netlify
Karena seluruh autentikasi, database, pembuatan PDF, pratinjau kanvas, dan pembuatan ZIP berjalan langsung dari browser klien ke Firebase tanpa memerlukan server Express di produksi:
- **`netlify.toml`**:
  ```toml
  [build]
    command = "npm run build"
    publish = "dist"

  [[redirects]]
    from = "/*"
    to = "/index.html"
    status = 200
  ```
- **`public/_redirects`**: Cadangan aturan rewrite SPA (`/* /index.html 200`).
- **Setup Satu Kali di Firebase Console**:
  1. Aktifkan metode **Email/Password** di *Firebase Authentication → Sign-in method*.
  2. Tambahkan domain Netlify (misalnya `invoice-notaris.netlify.app`) ke daftar **Authorized domains** di pengaturan Authentication Firebase.

---

## Bagian 6 — Master Prompt Siap Pakai untuk AI

Salin teks di dalam blok di bawah ini jika ingin meminta AI lain memahami atau membangun ulang website **Invoice Notaris** secara utuh:

```text
Bangun aplikasi web SaaS multi-tenant berbahasa Indonesia bernama "Invoice Notaris" untuk administrasi pembuatan dan pengarsipan Invoice serta Kwitansi resmi kantor Notaris/PPAT di Indonesia. Aplikasi harus berjalan 100% sebagai Single Page Application (SPA) statis (React + TypeScript + Vite + Tailwind CSS v4) yang siap dideploy ke Netlify dari GitHub tanpa ketergantungan backend Express di produksi, terhubung langsung dengan Firebase Authentication dan Cloud Firestore.

### 1. DESAIN VISUAL & PENGALAMAN PENGGUNA
- Palet warna: latar kanvas #F3F6F9, kartu #FFFFFF, tinta utama Navy #172A3A, aksen utama Deep Notary Teal #12695E (hover #0E544B), badge Final #E6F6F0 / teks #0E6245, badge Draft #FEF5E7 / teks #9A5B06, error #FEF2F2 / teks #991B1B.
- Tipografi: Inter / sistem sans-serif untuk antarmuka kerja; Times Roman (TimesRoman, Bold, Italic) untuk PDF resmi; terapkan tabular-nums pada seluruh angka Rupiah & tanggal serta font-mono untuk nomor rekening.
- Tata letak ruang kerja: Desktop memiliki sidebar kiri tetap (236px) dengan 3 menu ("Dasbor Dokumen", "Buat Dokumen", "Pengaturan") + tombol "Keluar", serta header atas lengket penampil nama profil notaris & @username. Mobile memiliki bilah navigasi bawah tetap (tinggi >= 48px per tombol).

### 2. HALAMAN LOGIN & REGISTRASI + ADEGAN 3D (Three.js)
- Tata letak dua kolom (desktop: kiri 7 kolom kanvas 3D gelap #0B1F2A, kanan 5 kolom kartu auth terang; mobile: hero 3D atas 320-360px + kartu auth di bawah).
- Formulir SANGAT SEDERHANA dengan 2 tab ("Masuk" / "Daftar") dan hanya 2 input: Username (3-40 karakter [a-zA-Z0-9._-]) dan Password (minimal 6 karakter, dengan tombol lihat/sembunyikan password). Tidak ada input email manual, foto profil, atau kolom tambahan.
- Pemetaan Auth: Konversi username normal ke email sintetis `<username_normal>@akun.invoicenotaris.id` dan gunakan Firebase Email/Password Auth. Jangan simpan password di Firestore. Tampilkan panduan aktivasi Email/Password Firebase Console jika error auth/operation-not-allowed muncul.
- Adegan 3D Interaktif (NotaryAuthScene3D):
  - WebGLRenderer ACESFilmicToneMapping + RoomEnvironment PMREM + FogExp2(0x0b1f2a, 0.045) + pencahayaan 3-titik (hemisphere teal, key directional emas hangat, rim emerald, fill emas).
  - Objek hero: Medali stempel LatheGeometry emas sikat (brushed gold) dengan 12 gigi tepi dan tekstur kanvas guilloché emerald-emas berikon timbangan; 3 cincin giroskopik orbital berputar multi-sumbu berlawanan; mahkota timbangan keadilan di puncak yang berayun seperti bandul; 3 lembaran akta mengilap yang mengorbit elips; pedestal obsidian dengan radial contact shadow; dan 48 partikel cahaya InstancedMesh bergerak heliks.
  - Interaksi & performa: Paralaks pointer halus memakai THREE.MathUtils.damp. Sertakan deteksi WebGL software renderer (SwiftShader/llvmpipe) untuk menonaktifkan shadow map/MSAA dan mengatur loop via WebGL2 fenceSync agar tetap lancar.

### 3. LOGIKA BISNIS, WAKTU WIB & VALIDASI
- Zona waktu: Seluruh tanggal berjalan, rentang "Hari Ini", "Minggu Ini" (Senin-Minggu), dan "Bulan Ini" memakai Asia/Jakarta (WIB) dengan interval [startDate, endDateExclusive).
- Mata uang: Rupiah bilangan bulat non-negatif saja (tanpa desimal), diformat "Rp1.250.000". Kolom Terbilang dan Perihal wajib diisi manual (sediakan tombol "Salin dari Keterangan" baris pertama untuk Perihal, bukan generator otomatis).
- Jenis Dokumen:
  - INVOICE: label "Ditagihkan Kepada" & "Penerima Pembayaran"; saat finalisasi wajib memiliki >= 1 rekening bank aktif terpilih.
  - KWITANSI: label "Telah Terima Dari" & "Kepada"; rekening bank opsional.
- Ringkasan Dasbor: 3 kartu KPI (Hari Ini, Minggu Ini, Bulan Ini) yang hanya menjumlahkan dokumen berstatus FINAL dan berjenis INVOICE dari koleksi dailyInvoiceAggregates.

### 4. SIKLUS DOKUMEN (DRAFT MUTABLE VS FINAL IMMUTABLE)
- Draft: Bisa dibuat, diedit, atau dihapus. Setiap pembaruan memakai optimistic concurrency (`expectedVersion`) dalam transaksi Firestore agar memicu VERSION_CONFLICT jika berubah di sesi lain.
- Finalisasi (Atomik):
  1. Validasi seluruh kolom wajib, profil notaris (fullName & city), dan cek duplikasi `normalizedLetterNumber` pada `finalLetterNumbers/{letterKey}`.
  2. Render PDF A4 resmi di browser terlebih dahulu (jika gagal atau > 4 MiB, draft tidak disentuh). Hitung SHA-256 PDF dan pecah menjadi potongan biner <= 400 KiB (`0000`, `0001`, ...).
  3. Jalankan 1 transaksi Firestore menulis sekaligus: kunci nomor surat (`finalLetterNumbers`), potongan PDF (`pdfChunks`), agregat harian (`dailyInvoiceAggregates` jika INVOICE), dan dokumen `FINAL` beserta `frozenSnapshot` (salinan beku profil, rekening terpilih, status/hash stempel).
  4. Setelah FINAL, dokumen & PDF tidak dapat diubah atau dihapus selamanya (baik di UI maupun firestore.rules).

### 5. MESIN PDF A4 & ARSIP ZIP SEPENUHNYA DI BROWSER
- PDF Generator (`pdf-lib`):
  - Ukuran A4 potret (595.28 x 841.89 pt), margin X 56 pt, atas 48 pt, bawah 50 pt. Sanitasi teks input ke WinAnsi aman.
  - Kop Notaris rata tengah: Nama kapital tebal 14 pt, Wilayah 10.5 pt, Narasi SK & Nomor SK 9.5 pt. Pastikan fungsi `splitLetterheadSkLines` memisahkan bagian "Nomor: AHU..." ke baris tersendiri di bawah SK Menteri agar tidak terlalu panjang.
  - Garis pemisah ganda, judul INVOICE/KWITANSI, Nomor Surat, blok klien & penerima, tabel `No. | Keterangan | Biaya` (dengan header tabel berulang otomatis bila berpindah halaman), Total, Terbilang (italic), Perihal, daftar rekening terpilih, dan blok tanda tangan kanan bawah dalam satu kesatuan tak terpecah.
  - Stempel PNG/JPG di blok tanda tangan: area stempel 112 pt (76 pt tanpa stempel) dengan ukuran gambar proporsional maksimal 198 x 104 pt agar stempel terlihat jelas dan besar namun tetap menjaga jarak aman tidak menabrak tanggal atau nama terang bergaris bawah.
- Pratinjau Kanvas (`pdfjs-dist`): Render live pratinjau A4 (debounce 380ms untuk draft; baca byte asli Firestore + verifikasi SHA-256 untuk final).
- Pengaturan & Stempel:
  - Profil kop surat, daftar penerima terdeduplikasi (case & whitespace insensitive) dengan Combobox pencarian + quick-add, rekening bank (simpan nomor sebagai string agar nol di depan utuh, soft-deactivate tanpa hapus), dan unggah stempel PNG/JPG <= 2 MiB dengan validasi magic-byte & dimensi IHDR/SOF di browser sebelum disimpan dalam chunk 400 KiB.
- Arsip ZIP (`fflate` zipSync): Pilih periode Bulanan atau Mingguan (Senin-Minggu) + filter jenis, gabungkan seluruh PDF Final periode tersebut ke folder `Invoice/` dan `Kwitansi/` dengan penanganan nama duplikat `_(2)`.

### 6. KEAMANAN FIRESTORE & DEPLOY NETLIFY
- Implementasikan `firestore.rules` dengan prinsip default-deny, isolasi ketat per `request.auth.uid`, larangan ubah/hapus dokumen FINAL dan `pdfChunks`/`finalLetterNumbers`, serta validasi `existsAfter` pada transaksi finalisasi.
- Sertakan `netlify.toml` (build `npm run build`, publish `dist`, rewrite `/* -> /index.html` status 200) dan `public/_redirects` agar routing SPA berjalan mulus di Netlify.
```
