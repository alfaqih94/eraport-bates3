import { SchoolSettings, Semester } from "@/types";

const BULAN_ID = [
  "Januari",
  "Februari",
  "Maret",
  "April",
  "Mei",
  "Juni",
  "Juli",
  "Agustus",
  "September",
  "Oktober",
  "November",
  "Desember",
];

const ROMAN_MAP: Record<number, string> = {
  1: "I",
  2: "II",
  3: "III",
  4: "IV",
  5: "V",
  6: "VI",
};

const TERBILANG_MAP: Record<number, string> = {
  1: "Satu",
  2: "Dua",
  3: "Tiga",
  4: "Empat",
  5: "Lima",
  6: "Enam",
};

/**
 * Document ID deterministik untuk koleksi 'class_reports'
 */
export function makeClassReportDocId(
  studentId: string,
  tahunAjaran: string,
  semester: Semester,
): string {
  const cleanTA = tahunAjaran.trim().replace(/[\/\\\s]+/g, "-");
  return `${studentId}__${cleanTA}__${semester}`;
}

/**
 * Ubah format YYYY-MM-DD menjadi "18 Desember 2026" tanpa bug zona waktu.
 */
export function formatTanggalIndonesia(dateStr?: string): string {
  if (!dateStr || !dateStr.trim()) {
    return "............................";
  }
  const match = dateStr.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return dateStr;

  const year = match[1];
  const monthIdx = Number(match[2]) - 1;
  const day = Number(match[3]);
  const monthName = BULAN_ID[monthIdx] || match[2];

  return `${day} ${monthName} ${year}`;
}

/**
 * Format Tempat, Tanggal Lahir siswa untuk lembar identitas rapor.
 */
export function formatTTLSiswa(tempat?: string, tanggal?: string): string {
  const cleanTempat = (tempat || "").trim();
  const cleanTgl = (tanggal || "").trim();
  if (!cleanTempat && !cleanTgl) return "-";
  if (!cleanTgl) return cleanTempat;
  const formattedTgl = formatTanggalIndonesia(cleanTgl);
  return cleanTempat ? `${cleanTempat}, ${formattedTgl}` : formattedTgl;
}

/**
 * Ubah angka tingkat 1-6 menjadi format rapor "IV (Empat)".
 */
export function formatTingkatRapor(tingkat: number): string {
  const roman = ROMAN_MAP[tingkat] || String(tingkat);
  const words = TERBILANG_MAP[tingkat];
  return words ? `${roman} (${words})` : roman;
}

/**
 * Teks keputusan default untuk Semester Genap.
 */
export function getDefaultKeputusan(tingkat: number): string {
  if (tingkat >= 6) {
    return "Lulus";
  }
  return `Naik ke Kelas ${formatTingkatRapor(tingkat + 1)}`;
}

/**
 * Menggabungkan alamat lengkap sekolah untuk Kop Surat dan Identitas.
 */
export function formatAlamatSekolah(settings: SchoolSettings): string {
  const parts = [
    settings.alamat,
    settings.desaKelurahan,
    settings.kecamatan,
    settings.kabupatenKota,
    settings.provinsi,
  ]
    .map((p) => (p || "").trim())
    .filter(Boolean);

  const base = parts.join(", ");
  const kodePos = (settings.kodePos || "").trim();
  if (base && kodePos) return `${base} ${kodePos}`;
  return base || kodePos || "-";
}

/**
 * Saran kegiatan ekstrakurikuler umum SD di Indonesia.
 */
export const EXTRACURRICULAR_SUGGESTIONS: string[] = [
  "Pramuka",
  "Drumband",
  "Tari Tradisional",
  "Pencak Silat",
  "Tahfidz / BTQ",
  "Futsal",
  "Bola Voli",
  "Seni Lukis / Kaligrafi",
  "Dokter Kecil / UKS",
  "Pantomim",
];

/**
 * Template cepat Catatan Wali Kelas sesuai gaya Kurikulum Merdeka SD.
 */
export const CATATAN_WALI_TEMPLATES: { label: string; text: string }[] = [
  {
    label: "Prestasi Baik",
    text: "Pertahankan prestasi dan semangat belajarmu yang luar biasa. Teruslah menjadi teladan yang baik bagi teman-teman di kelas.",
  },
  {
    label: "Tingkatkan Ketekunan",
    text: "Ananda memiliki potensi yang baik. Terus tingkatkan ketekunan, kepercayaan diri, dan keaktifan dalam bertanya maupun berdiskusi di kelas.",
  },
  {
    label: "Perlu Pendampingan",
    text: "Mohon kerja sama orang tua untuk terus mendampingi ananda belajar secara rutin di rumah, khususnya dalam membaca, menulis, dan berhitung.",
  },
  {
    label: "Kehadiran & Disiplin",
    text: "Ananda menunjukkan sikap sopan dan ceria. Tingkat kehadiran dan kedisiplinan perlu dijaga agar hasil belajar semester berikutnya semakin optimal.",
  },
];

/**
 * Mengonversi input angka absensi menjadi bilangan bulat >= 0.
 */
export function parseAttendanceNumber(raw: string): number {
  const num = Number(raw);
  if (!Number.isFinite(num) || num < 0) return 0;
  return Math.floor(num);
}
