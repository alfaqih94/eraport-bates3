import { LearningObjective, Semester } from "@/types";

/**
 * Membuat Document ID unik dan aman untuk koleksi 'grades'
 * (mengganti '/' pada tahun ajaran agar valid di Firestore).
 */
export function makeGradeDocId(
  studentId: string,
  subjectId: string,
  tahunAjaran: string,
  semester: Semester,
): string {
  const cleanTA = tahunAjaran.trim().replace(/[\/\\\s]+/g, "-");
  return `${studentId}__${subjectId}__${cleanTA}__${semester}`;
}

/**
 * Mengurutkan kode TP secara alami (TP.1, TP.2, ..., TP.10).
 */
export function sortTPs(list: LearningObjective[]): LearningObjective[] {
  return [...list].sort((a, b) =>
    a.kodeTP.localeCompare(b.kodeTP, "id", {
      numeric: true,
      sensitivity: "base",
    }),
  );
}

/**
 * Merapikan kalimat deskripsi TP agar mengalir alami setelah kata "dalam ...".
 * Contoh: "Peserta didik mampu memahami pecahan sederhana."
 * menjadi "memahami pecahan sederhana".
 */
export function cleanTPText(raw: string): string {
  let text = raw.trim().replace(/[.]+$/, "").trim();
  if (!text) return "";

  // Hapus awalan umum ATP Kurikulum Merdeka jika guru menempelkan langsung
  text = text.replace(/^(peserta didik|siswa|murid)\s+(mampu|dapat)\s+/i, "");

  // Ubah huruf pertama menjadi huruf kecil hanya jika bukan singkatan (seperti KPK, IPAS, P5)
  if (/^[A-Z][a-z]/.test(text)) {
    text = text[0].toLowerCase() + text.slice(1);
  }

  return text;
}

/**
 * Validasi input teks angka nilai (rentang 0 - 100, menerima desimal titik atau koma).
 */
export function parseScoreInput(raw: string): {
  value: number | null;
  invalid: boolean;
} {
  const trimmed = raw.trim();
  if (trimmed === "") {
    return { value: null, invalid: false };
  }

  const normalized = trimmed.replace(",", ".");
  const num = Number(normalized);

  if (!Number.isFinite(num) || num < 0 || num > 100) {
    return { value: null, invalid: true };
  }

  return {
    value: Math.round(num * 100) / 100,
    invalid: false,
  };
}

/**
 * Menghitung rata-rata TP dan Nilai Akhir (NA) sesuai bobot TP & SAS.
 */
export function computeFinalScore(
  nilaiTP: Record<string, number | null>,
  tps: LearningObjective[],
  nilaiSAS: number | null,
  bobotTP: number,
  bobotSAS: number,
): { rataTP: number | null; nilaiAkhir: number | null } {
  const scoredValues: number[] = [];

  for (const tp of tps) {
    const val = nilaiTP[tp.id];
    if (
      typeof val === "number" &&
      Number.isFinite(val) &&
      val >= 0 &&
      val <= 100
    ) {
      scoredValues.push(val);
    }
  }

  const rataTP =
    scoredValues.length > 0
      ? Math.round(
          (scoredValues.reduce((acc, v) => acc + v, 0) / scoredValues.length) *
            100,
        ) / 100
      : null;

  const hasSAS =
    typeof nilaiSAS === "number" &&
    Number.isFinite(nilaiSAS) &&
    nilaiSAS >= 0 &&
    nilaiSAS <= 100;

  let nilaiAkhir: number | null = null;
  const totalBobot = bobotTP + bobotSAS;

  if (rataTP !== null && hasSAS && totalBobot > 0) {
    nilaiAkhir = Math.round(
      (rataTP * bobotTP + nilaiSAS * bobotSAS) / totalBobot,
    );
  } else if (rataTP !== null) {
    nilaiAkhir = Math.round(rataTP);
  } else if (hasSAS) {
    nilaiAkhir = Math.round(nilaiSAS);
  }

  return { rataTP, nilaiAkhir };
}

/**
 * Menyusun deskripsi capaian kompetensi tertinggi & terendah otomatis
 * dari daftar skor Tujuan Pembelajaran (TP).
 */
export function generateDescriptions(
  nilaiTP: Record<string, number | null>,
  tps: LearningObjective[],
): { deskripsiTertinggi: string; deskripsiTerendah: string } {
  const orderedTps = sortTPs(tps);
  const scored: { tp: LearningObjective; score: number; order: number }[] = [];

  orderedTps.forEach((tp, idx) => {
    const val = nilaiTP[tp.id];
    if (
      typeof val === "number" &&
      Number.isFinite(val) &&
      val >= 0 &&
      val <= 100
    ) {
      scored.push({ tp, score: val, order: idx });
    }
  });

  if (scored.length === 0) {
    return { deskripsiTertinggi: "", deskripsiTerendah: "" };
  }

  const sorted = [...scored].sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return a.order - b.order;
  });

  const highest = sorted[0];
  const lowest = sorted[sorted.length - 1];

  const formatMax = (score: number, text: string): string => {
    if (!text) return "";
    if (score >= 90) {
      return `Menunjukkan penguasaan yang sangat baik dalam ${text}.`;
    }
    if (score >= 80) {
      return `Menunjukkan penguasaan yang baik dalam ${text}.`;
    }
    if (score >= 70) {
      return `Menunjukkan penguasaan yang cukup baik dalam ${text}.`;
    }
    return `Mulai menunjukkan pemahaman dalam ${text}.`;
  };

  const formatMin = (score: number, text: string): string => {
    if (!text) return "";
    if (score >= 85) {
      return `Perlu penguatan lanjutan dalam ${text} agar capaian semakin optimal.`;
    }
    if (score >= 70) {
      return `Perlu peningkatan dalam ${text}.`;
    }
    return `Perlu bimbingan dan pendampingan dalam ${text}.`;
  };

  // Kasus 1: baru 1 TP yang dinilai
  if (sorted.length === 1) {
    const txt = cleanTPText(highest.tp.deskripsiTP);
    if (highest.score >= 70) {
      return {
        deskripsiTertinggi: formatMax(highest.score, txt),
        deskripsiTerendah: "",
      };
    }
    return {
      deskripsiTertinggi: "",
      deskripsiTerendah: formatMin(highest.score, txt),
    };
  }

  // Kasus 2: semua TP memiliki skor yang sama persis
  if (highest.score === lowest.score) {
    const first = cleanTPText(sorted[0].tp.deskripsiTP);
    const second = cleanTPText(sorted[1].tp.deskripsiTP);
    const combined =
      sorted.length === 2
        ? `${first} serta ${second}`
        : `${first}, ${second}, serta materi terkait lainnya`;

    if (highest.score >= 70) {
      return {
        deskripsiTertinggi: formatMax(highest.score, combined),
        deskripsiTerendah: "",
      };
    }
    return {
      deskripsiTertinggi: "",
      deskripsiTerendah: formatMin(lowest.score, combined),
    };
  }

  // Kasus normal: ada TP tertinggi dan TP terendah berbeda
  return {
    deskripsiTertinggi: formatMax(
      highest.score,
      cleanTPText(highest.tp.deskripsiTP),
    ),
    deskripsiTerendah: formatMin(
      lowest.score,
      cleanTPText(lowest.tp.deskripsiTP),
    ),
  };
}
