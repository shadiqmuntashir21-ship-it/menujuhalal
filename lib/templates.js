export const DEFAULT_BUDGET_CATEGORIES = [
  { name: 'Gedung dan venue', icon: '⌂' },
  { name: 'Catering', icon: '♨' },
  { name: 'Dekorasi', icon: '✿' },
  { name: 'Makeup artist', icon: '✧' },
  { name: 'Busana pengantin', icon: '◈' },
  { name: 'Dokumentasi', icon: '◎' },
  { name: 'Undangan', icon: '✉' },
  { name: 'Souvenir', icon: '◇' },
  { name: 'Mahar', icon: '♡' },
  { name: 'Seserahan', icon: '❖' },
  { name: 'Administrasi pernikahan', icon: '▤' },
  { name: 'Transportasi', icon: '◫' },
  { name: 'Akomodasi', icon: '◰' },
  { name: 'Entertainment', icon: '♪' },
  { name: 'Konsumsi keluarga', icon: '◉' },
  { name: 'Kebutuhan adat', icon: '❋' },
  { name: 'Dana cadangan', icon: '⛨' },
  { name: 'Kebutuhan lainnya', icon: '·' },
];

export const DEFAULT_FUNDING_SOURCES = [
  { name: 'Tabungan Calon Pengantin Laki-laki', source_type: 'groom', target_amount: 0, initial_balance: 0, monthly_saving_target: 0 },
  { name: 'Tabungan Calon Pengantin Perempuan', source_type: 'bride', target_amount: 0, initial_balance: 0, monthly_saving_target: 0 },
  { name: 'Kontribusi Keluarga', source_type: 'family', target_amount: 0, initial_balance: 0, monthly_saving_target: 0 },
  { name: 'Sumber Pendanaan Lainnya', source_type: 'other', target_amount: 0, initial_balance: 0, monthly_saving_target: 0 },
];

export const TIMELINE_PHASES = [
  '12 Bulan Sebelum',
  '6 Bulan Sebelum',
  '3 Bulan Sebelum',
  '1 Bulan Sebelum',
  '2 Minggu Sebelum',
  '1 Minggu Sebelum',
  'H-1',
  'Hari H',
  'Setelah Pernikahan',
];

export const VENDOR_STATUSES = [
  'Dalam pencarian',
  'Sudah dihubungi',
  'Dalam perbandingan',
  'Negosiasi',
  'Terkonfirmasi',
  'DP dibayarkan',
  'Lunas',
  'Selesai',
  'Dibatalkan',
];

export const GUEST_GROUPS = [
  'Keluarga',
  'Sahabat',
  'Teman sekolah',
  'Teman kuliah',
  'Rekan kerja',
  'Organisasi',
  'Tetangga',
  'Tamu kehormatan',
  'Lainnya',
];

const PHASE_OFFSETS_DAYS = {
  '12 Bulan Sebelum': -360,
  '6 Bulan Sebelum': -180,
  '3 Bulan Sebelum': -90,
  '1 Bulan Sebelum': -30,
  '2 Minggu Sebelum': -14,
  '1 Minggu Sebelum': -7,
  'H-1': -1,
  'Hari H': 0,
  'Setelah Pernikahan': 7,
};

export function offsetDate(baseDateStr, deltaDays) {
  if (!baseDateStr || !/^\d{4}-\d{2}-\d{2}$/.test(baseDateStr)) return '';
  const d = new Date(`${baseDateStr}T12:00:00Z`);
  if (Number.isNaN(d.getTime())) return '';
  d.setUTCDate(d.getUTCDate() + deltaDays);
  return d.toISOString().slice(0, 10);
}

export const CHECKLIST_TEMPLATES = [
  // 12 Bulan Sebelum
  { phase: '12 Bulan Sebelum', title: 'Tentukan konsep pernikahan & pembagian kota/acara', category: 'Perencanaan', priority: 'Tinggi', assignee_role: 'Bersama' },
  { phase: '12 Bulan Sebelum', title: 'Sepakati target anggaran total & sumber dana', category: 'Keuangan', priority: 'Tinggi', assignee_role: 'Bersama' },
  { phase: '12 Bulan Sebelum', title: 'Riset & survei venue untuk setiap acara', category: 'Venue', priority: 'Tinggi', assignee_role: 'Bersama' },
  { phase: '12 Bulan Sebelum', title: 'Diskusi awal bersama orang tua kedua belah pihak', category: 'Keluarga', priority: 'Tinggi', assignee_role: 'Keluarga' },
  // 6 Bulan Sebelum
  { phase: '6 Bulan Sebelum', title: 'Kunci venue & bayar DP gedung/lokasi acara', category: 'Venue', priority: 'Tinggi', assignee_role: 'Bersama' },
  { phase: '6 Bulan Sebelum', title: 'Konfirmasi vendor catering, dekorasi, & dokumentasi', category: 'Vendor', priority: 'Tinggi', assignee_role: 'Bersama' },
  { phase: '6 Bulan Sebelum', title: 'Konfirmasi MUA & busana pengantin', category: 'Busana', priority: 'Sedang', assignee_role: 'Calon Pengantin Perempuan' },
  { phase: '6 Bulan Sebelum', title: 'Susun daftar awal tamu unik per acara', category: 'Undangan', priority: 'Sedang', assignee_role: 'Bersama' },
  { phase: '6 Bulan Sebelum', title: 'Tentukan cincin nikah & konsep mahar/seserahan', category: 'Mahar', priority: 'Sedang', assignee_role: 'Calon Pengantin Laki-laki' },
  // 3 Bulan Sebelum
  { phase: '3 Bulan Sebelum', title: 'Urus surat pengantar RT/RW/Kelurahan (N1–N4)', category: 'Administrasi', priority: 'Tinggi', assignee_role: 'Bersama' },
  { phase: '3 Bulan Sebelum', title: 'Cek kesehatan pra-nikah & vaksin TT', category: 'Kesehatan', priority: 'Tinggi', assignee_role: 'Calon Pengantin Perempuan' },
  { phase: '3 Bulan Sebelum', title: 'Desain & pesan undangan cetak/digital serta souvenir', category: 'Undangan', priority: 'Sedang', assignee_role: 'Bersama' },
  { phase: '3 Bulan Sebelum', title: 'Pesan akomodasi & tiket perjalanan keluarga luar kota', category: 'Logistik', priority: 'Sedang', assignee_role: 'Keluarga' },
  // 1 Bulan Sebelum
  { phase: '1 Bulan Sebelum', title: 'Finalisasi pendaftaran KUA / SIMKAH & verifikasi wali/saksi', category: 'Administrasi', priority: 'Tinggi', assignee_role: 'Bersama' },
  { phase: '1 Bulan Sebelum', title: 'Fitting terakhir busana pengantin & seragam keluarga', category: 'Busana', priority: 'Tinggi', assignee_role: 'Bersama' },
  { phase: '1 Bulan Sebelum', title: 'Technical meeting dengan WO & seluruh vendor utama', category: 'Vendor', priority: 'Tinggi', assignee_role: 'WO / Panitia' },
  { phase: '1 Bulan Sebelum', title: 'Mulai kirim undangan & pantau konfirmasi RSVP', category: 'Undangan', priority: 'Tinggi', assignee_role: 'Bersama' },
  { phase: '1 Bulan Sebelum', title: 'Pengemasan & dekorasi kotak seserahan/mahar', category: 'Seserahan', priority: 'Sedang', assignee_role: 'Calon Pengantin Laki-laki' },
  // 2 Minggu Sebelum
  { phase: '2 Minggu Sebelum', title: 'Finalisasi jumlah porsi catering berdasarkan RSVP', category: 'Catering', priority: 'Tinggi', assignee_role: 'Bersama' },
  { phase: '2 Minggu Sebelum', title: 'Selesaikan pelunasan vendor yang jatuh tempo', category: 'Keuangan', priority: 'Tinggi', assignee_role: 'Bersama' },
  { phase: '2 Minggu Sebelum', title: 'Finalisasi rundown Hari H & bagikan ke panitia keluarga', category: 'Rundown', priority: 'Tinggi', assignee_role: 'WO / Panitia' },
  // 1 Minggu Sebelum
  { phase: '1 Minggu Sebelum', title: 'Konfirmasi ulang jam hadir seluruh vendor & transportasi', category: 'Vendor', priority: 'Tinggi', assignee_role: 'WO / Panitia' },
  { phase: '1 Minggu Sebelum', title: 'Siapkan amplop tips/operasional & dokumen KUA asli', category: 'Logistik', priority: 'Sedang', assignee_role: 'Keluarga' },
  { phase: '1 Minggu Sebelum', title: 'Follow-up terakhir tamu yang belum konfirmasi kehadiran', category: 'Undangan', priority: 'Sedang', assignee_role: 'Bersama' },
  // H-1
  { phase: 'H-1', title: 'Cek kesiapan dekorasi, sound system, & area akad/resepsi', category: 'Venue', priority: 'Tinggi', assignee_role: 'WO / Panitia' },
  { phase: 'H-1', title: 'Serahkan mahar, cincin, & perlengkapan akad ke PIC terpercaya', category: 'Mahar', priority: 'Tinggi', assignee_role: 'Keluarga' },
  { phase: 'H-1', title: 'Istirahat cukup & siapkan kondisi fisik pasangan', category: 'Pribadi', priority: 'Tinggi', assignee_role: 'Bersama' },
  // Hari H
  { phase: 'Hari H', title: 'Pelaksanaan doa bersama, akad nikah, & dokumentasi keluarga', category: 'Acara Utama', priority: 'Tinggi', assignee_role: 'Bersama' },
  { phase: 'Hari H', title: 'Pastikan PIC mencatat kehadiran tamu & penyerahan kotak hadiah', category: 'Logistik', priority: 'Sedang', assignee_role: 'Keluarga' },
  // Setelah Pernikahan
  { phase: 'Setelah Pernikahan', title: 'Selesaikan sisa administrasi & terima buku nikah/dokumen resmi', category: 'Administrasi', priority: 'Sedang', assignee_role: 'Bersama' },
  { phase: 'Setelah Pernikahan', title: 'Tinjau hasil foto/video & kirim ucapan terima kasih kepada tamu/vendor', category: 'Dokumentasi', priority: 'Rendah', assignee_role: 'Bersama' },
  { phase: 'Setelah Pernikahan', title: 'Rekap akhir seluruh pengeluaran & tutup buku anggaran', category: 'Keuangan', priority: 'Sedang', assignee_role: 'Bersama' },
];

export function buildTaskTemplates(weddingDate = '', phases = null) {
  return CHECKLIST_TEMPLATES
    .filter((t) => !phases || phases.includes(t.phase))
    .map((t) => ({
      ...t,
      due_date: offsetDate(weddingDate, PHASE_OFFSETS_DAYS[t.phase] ?? -30),
    }));
}

export const SIMPLE_CHECKLIST_TEMPLATES = [
  { phase: 'Persiapan Utama', title: 'Tentukan tanggal, lokasi, & susunan agenda acara', category: 'Umum', priority: 'Tinggi', assignee_role: 'Bersama' },
  { phase: 'Persiapan Utama', title: 'Booking gedung / lokasi akad & resepsi', category: 'Venue', priority: 'Tinggi', assignee_role: 'Bersama' },
  { phase: 'Persiapan Utama', title: 'Tentukan catering & perkiraan porsi tamu', category: 'Catering', priority: 'Tinggi', assignee_role: 'Bersama' },
  { phase: 'Persiapan Utama', title: 'Pilih dekorasi, MUA, busana, & dokumentasi', category: 'Vendor', priority: 'Sedang', assignee_role: 'Bersama' },
  { phase: 'Persiapan Utama', title: 'Siapkan berkas KUA (N1–N4, KTP, KK, pas foto)', category: 'Administrasi', priority: 'Tinggi', assignee_role: 'Bersama' },
  { phase: 'Persiapan Utama', title: 'Lengkapi mahar, cincin, & daftar seserahan', category: 'Seserahan', priority: 'Sedang', assignee_role: 'Bersama' },
  { phase: 'Persiapan Utama', title: 'Susun daftar undangan & mulai sebar undangan', category: 'Undangan', priority: 'Sedang', assignee_role: 'Bersama' },
  { phase: 'Persiapan Utama', title: 'Cek kesehatan pra-nikah / vaksin TT', category: 'Kesehatan', priority: 'Sedang', assignee_role: 'Bersama' },
  { phase: 'Persiapan Utama', title: 'Finalisasi rundown & koordinasi dengan keluarga/WO', category: 'Rundown', priority: 'Sedang', assignee_role: 'Bersama' },
  { phase: 'Persiapan Utama', title: 'Lunasi pembayaran vendor sebelum Hari H', category: 'Keuangan', priority: 'Tinggi', assignee_role: 'Bersama' },
];

export const DOCUMENT_TEMPLATES = [
  { doc_category: 'Administrasi KUA', owner_side: 'Calon Pengantin Laki-laki', title: 'Surat Pengantar Nikah RT/RW/Kelurahan (N1–N4) — CPP', is_private: 0 },
  { doc_category: 'Administrasi KUA', owner_side: 'Calon Pengantin Perempuan', title: 'Surat Pengantar Nikah RT/RW/Kelurahan (N1–N4) — CPW', is_private: 0 },
  { doc_category: 'Dokumen Pribadi', owner_side: 'Bersama', title: 'Fotokopi KTP & KK CPP, CPW, dan Orang Tua', is_private: 1 },
  { doc_category: 'Dokumen Pribadi', owner_side: 'Bersama', title: 'Fotokopi Akta Kelahiran & Ijazah Terakhir', is_private: 1 },
  { doc_category: 'Administrasi KUA', owner_side: 'Bersama', title: 'Pas Foto Latar Biru 2x3 (4 lembar) & 4x6 (2 lembar)', is_private: 0 },
  { doc_category: 'Dokumen Kesehatan', owner_side: 'Calon Pengantin Perempuan', title: 'Surat Keterangan Sehat & Imunisasi TT (Puskesmas/RS)', is_private: 1 },
  { doc_category: 'Administrasi KUA', owner_side: 'Bersama', title: 'Surat Rekomendasi Nikah KUA (jika beda kecamatan/kota)', is_private: 0 },
  { doc_category: 'Administrasi KUA', owner_side: 'Bersama', title: 'Pendaftaran Online SIMKAH & Bukti Setor PNBP (jika di luar KUA)', is_private: 0 },
  { doc_category: 'Kontrak Vendor', owner_side: 'Bersama', title: 'Kontrak & Invoice Venue / Gedung', is_private: 0 },
  { doc_category: 'Kontrak Vendor', owner_side: 'Bersama', title: 'Kontrak Catering, Dekorasi, & Dokumentasi', is_private: 0 },
];
