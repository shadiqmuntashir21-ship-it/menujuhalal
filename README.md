# Menuju Halal — Wedding Management System

Aplikasi persiapan pernikahan terintegrasi **Multi-Kota & Multi-Acara** untuk pasangan calon pengantin.

## Fitur Utama
- **Multi-City → Multi-Event + Kebutuhan Bersama**: setiap kota dan acara memiliki alokasi anggaran, daftar tamu, vendor, tugas, dan rundown tersendiri.
- **Dashboard Dinamis & Readiness Score**: hitung mundur Hari H, skor kesiapan berbasis progres aktual, agenda terdekat, tagihan jatuh tempo, dan ringkasan per kota/acara.
- **Budget & Financial Planning**: pembeda jelas antara estimasi, kesepakatan aktual, sudah dibayar, dan sisa kewajiban; grafik SVG distribusi kategori, perbandingan kota, serta proyeksi arus kas & tabungan.
- **Master Guest List Lintas Acara**: satu identitas tamu dapat diundang ke banyak acara tanpa duplikasi, lengkap dengan impor/ekspor CSV deduplikasi dan tautan WhatsApp personal.
- **Vendor Management**: pipeline 9 status, perbandingan paket penawaran, sinkronisasi otomatis ke anggaran, dan pembayaran bertahap (`DP` → `Lunas`).
- **Checklist, Kalender, Rundown & Dokumen KUA**: template checklist berdasarkan tahapan waktu (`12 Bulan` s/d `Setelah Pernikahan`), kalender persiapan, rundown siap cetak/CSV, dan dokumen privat khusus pasangan.
- **Mahar, Seserahan & Moodboard**: foto referensi, status pembelian/pengemasan, sinkronisasi otomatis ke anggaran, dan inspirasi palet warna.
- **Kolaborasi Pasangan & Tim**: tautan undangan dengan hak akses per peran (`owner`, `partner`, `treasurer`, `family`, `wo`, `viewer`), lingkup kota/acara, dan riwayat aktivitas.

## Arsitektur Database
Backend (`lib/db.js`) mendukung 3 mode penyimpanan relasional (25 tabel SQLite):
1. **Vercel Cloud SQLite (Default Produksi)**: database SQLite relasional tersimpan di **Vercel Private Blob** dengan enkripsi **AES-256-GCM** (`MH_DB_ENCRYPTION_KEY`) dan caching ETag — nol konfigurasi token pihak ketiga.
2. **Cloudflare D1 (Opsional)**: aktif otomatis jika `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_D1_DATABASE_ID`, dan `CLOUDFLARE_API_TOKEN` diset.
3. **Local SQLite (`node:sqlite`)**: aktif otomatis saat menjalankan `npm run dev` atau `npm test`.

## Menjalankan Secara Lokal
```bash
npm run dev   # http://localhost:3000 (SQLite lokal di .local/menujuhalal.sqlite)
npm test      # Menjalankan skenario pengujian end-to-end & enkripsi
```