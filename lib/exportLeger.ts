import ExcelJS from "exceljs";
import {
  ClassData,
  GradeData,
  SchoolSettings,
  StudentData,
  SubjectData,
} from "@/types";

export interface ExportLegerParams {
  settings: SchoolSettings;
  cls: ClassData;
  students: StudentData[];
  subjects: SubjectData[];
  gradesByStudentSubject: Record<string, Record<string, GradeData>>;
  waliKelas: { nama: string; nip?: string };
}

interface PreparedSubject {
  subject: SubjectData;
  displayName: string;
  isMulok: boolean;
  headerColor: string;
}

const MULOK_COLORS = [
  "FFBFBFBF",
  "FFB1A0C7",
  "FF00FFFF",
  "FF92D050",
  "FFFFFF99",
];

function colToLetter(col: number): string {
  let temp = col;
  let letter = "";
  while (temp > 0) {
    const mod = (temp - 1) % 26;
    letter = String.fromCharCode(65 + mod) + letter;
    temp = Math.floor((temp - mod) / 26);
  }
  return letter;
}

function toRomanClass(tingkat: number, namaKelas: string): string {
  const romans: Record<number, string> = {
    1: "I",
    2: "II",
    3: "III",
    4: "IV",
    5: "V",
    6: "VI",
  };
  const cleanName = (namaKelas || "").replace(/^kelas\s+/i, "").trim();
  const suffixMatch = cleanName.match(/^[1-6]\s*([A-Za-z0-9-]+)$/);
  if (suffixMatch && romans[tingkat]) {
    return `${romans[tingkat]}${suffixMatch[1].toUpperCase()}`;
  }
  if (/^[IVX]+[A-Za-z0-9-]*$/i.test(cleanName)) {
    return cleanName.toUpperCase();
  }
  return romans[tingkat] || cleanName || String(tingkat);
}

function readStringField(
  obj: Record<string, unknown>,
  keys: string[],
  fallback = "",
): string {
  for (const key of keys) {
    const val = obj[key];
    if (typeof val === "string" && val.trim().length > 0) {
      return val.trim();
    }
  }
  return fallback;
}

function formatTanggalIndo(raw: string): string {
  const trimmed = raw.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    const [y, m, d] = trimmed.split("-").map(Number);
    const dt = new Date(y, m - 1, d);
    return new Intl.DateTimeFormat("id-ID", {
      day: "numeric",
      month: "long",
      year: "numeric",
    }).format(dt);
  }
  return trimmed;
}

function isMulokSubject(subj: SubjectData): boolean {
  const extra = subj as unknown as Record<string, unknown>;
  const kelompok =
    typeof extra.kelompok === "string" ? extra.kelompok.toLowerCase() : "";
  if (kelompok.includes("muatan lokal") || kelompok.includes("mulok")) {
    return true;
  }
  const nama = (subj.namaMapel || "").toLowerCase();
  return /muatan\s+lokal|mulok|bahasa\s+madura|basa\s+madura|bahasa\s+jawa|basa\s+jawa|bahasa\s+sunda|bahasa\s+daerah|basa\s+daerah/.test(
    nama,
  );
}

function isArtsSubject(subj: SubjectData): boolean {
  const nama = (subj.namaMapel || "").toLowerCase();
  return /^seni\s*(pilihan|rupa|musik|tari|teater|budaya)|^sbdp/.test(nama);
}

function pickSubjectColor(displayName: string, fallbackIndex: number): string {
  const lower = displayName.toLowerCase();
  if (lower.includes("agama")) return "FFFFFF99"; // Kuning lembut
  if (
    lower.includes("pancasila") ||
    lower.includes("ppkn") ||
    lower.includes("pkn")
  ) {
    return "FFCCFF66"; // Hijau limau
  }
  if (lower.includes("indonesia")) return "FFFF33CC"; // Merah muda/magenta
  if (lower.includes("matematika")) return "FF00FFFF"; // Cyan
  if (
    lower.includes("pengetahuan alam") ||
    lower.includes("ipas") ||
    lower.includes("ipa")
  ) {
    return "FF00CCFF"; // Biru toska
  }
  if (lower.includes("seni") || lower.includes("sbdp")) return "FFFFFF00"; // Kuning cerah
  if (
    lower.includes("jasmani") ||
    lower.includes("pjok") ||
    lower.includes("penjas")
  ) {
    return "FFD9D9D9"; // Abu-abu
  }
  if (lower.includes("inggris")) return "FFF8CBAD"; // Peach

  const palette = ["FFE2EFDA", "FFDDEBF7", "FFFFF2CC", "FFFCE4D6", "FFEDEDED"];
  return palette[fallbackIndex % palette.length];
}

function prepareSubjects(subjects: SubjectData[]): PreparedSubject[] {
  const nonMulokRaw = subjects.filter((s) => !isMulokSubject(s));
  const mulokRaw = subjects.filter((s) => isMulokSubject(s));
  const artsCount = nonMulokRaw.filter((s) => isArtsSubject(s)).length;

  const nonMulok: PreparedSubject[] = nonMulokRaw.map((subj, idx) => {
    let displayName = subj.namaMapel;
    if (isArtsSubject(subj)) {
      if (artsCount === 1 || /^seni\s*pilihan$/i.test(subj.namaMapel.trim())) {
        displayName = "Seni Budaya";
      }
    }
    return {
      subject: subj,
      displayName,
      isMulok: false,
      headerColor: pickSubjectColor(displayName, idx),
    };
  });

  const mulok: PreparedSubject[] = mulokRaw.map((subj, idx) => ({
    subject: subj,
    displayName: subj.namaMapel,
    isMulok: true,
    headerColor: MULOK_COLORS[idx % MULOK_COLORS.length],
  }));

  return [...nonMulok, ...mulok];
}

function computeCompetitionRanks(values: (number | null)[]): (number | "")[] {
  return values.map((val) => {
    if (val === null || !Number.isFinite(val)) return "";
    let higher = 0;
    for (const other of values) {
      if (other !== null && Number.isFinite(other) && other > val) {
        higher++;
      }
    }
    return higher + 1;
  });
}

function truncateLabel(text: string, maxLen = 28): string {
  if (text.length <= maxLen) return text;
  return `${text.slice(0, maxLen - 3).trimEnd()}...`;
}

function renderDayaSerapChart(
  labels: string[],
  values: number[],
  widthPx: number,
  heightPx: number,
): string | null {
  if (typeof document === "undefined") return null;

  const scale = 2;
  const canvas = document.createElement("canvas");
  canvas.width = widthPx * scale;
  canvas.height = heightPx * scale;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  ctx.scale(scale, scale);

  // Latar belakang putih
  ctx.fillStyle = "#FFFFFF";
  ctx.fillRect(0, 0, widthPx, heightPx);

  // Judul grafik
  ctx.fillStyle = "#000000";
  ctx.font = "bold 15px Calibri, Arial, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("GRAFIK DAYA SERAP", widthPx / 2, 20);

  const padLeft = 72;
  const padRight = 24;
  const padTop = 44;
  const padBottom = 108;
  const plotW = Math.max(100, widthPx - padLeft - padRight);
  const plotH = Math.max(80, heightPx - padTop - padBottom);
  const maxVal = 100;

  // Label sumbu Y (vertikal)
  ctx.save();
  ctx.translate(20, padTop + plotH / 2);
  ctx.rotate(-Math.PI / 2);
  ctx.fillStyle = "#000000";
  ctx.font = "12px Calibri, Arial, sans-serif";
  ctx.textAlign = "center";
  ctx.fillText("DAYA SERAP (%)", 0, 0);
  ctx.restore();

  // Garis grid horizontal dan angka sumbu Y
  ctx.font = "10px Calibri, Arial, sans-serif";
  ctx.textAlign = "right";
  ctx.textBaseline = "middle";
  for (let tick = 0; tick <= maxVal; tick += 10) {
    const y = padTop + plotH - (tick / maxVal) * plotH;
    ctx.strokeStyle = tick === 0 ? "#808080" : "#D9D9D9";
    ctx.lineWidth = tick === 0 ? 1 : 0.75;
    ctx.beginPath();
    ctx.moveTo(padLeft, y);
    ctx.lineTo(padLeft + plotW, y);
    ctx.stroke();

    ctx.fillStyle = "#000000";
    ctx.fillText(String(tick), padLeft - 8, y);
  }

  // Batang grafik
  const count = Math.max(1, labels.length);
  const slotW = plotW / count;
  const barW = Math.min(36, Math.max(14, slotW * 0.5));

  labels.forEach((label, idx) => {
    const rawVal = Math.max(0, Math.min(maxVal, values[idx] ?? 0));
    const barH = (rawVal / maxVal) * plotH;
    const centerX = padLeft + slotW * idx + slotW / 2;
    const x = centerX - barW / 2;
    const y = padTop + plotH - barH;

    if (barH > 0) {
      ctx.fillStyle = "#8DFF29";
      ctx.fillRect(x, y, barW, barH);
    }

    // Angka di atas batang
    ctx.fillStyle = "#000000";
    ctx.font = "10px Calibri, Arial, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "bottom";
    ctx.fillText(String(Math.round(rawVal)), centerX, y - 4);

    // Tick kecil di sumbu X
    ctx.strokeStyle = "#808080";
    ctx.lineWidth = 0.75;
    ctx.beginPath();
    ctx.moveTo(centerX, padTop + plotH);
    ctx.lineTo(centerX, padTop + plotH + 4);
    ctx.stroke();

    // Label mapel miring di bawah sumbu X
    ctx.save();
    ctx.translate(centerX + 4, padTop + plotH + 10);
    ctx.rotate(-0.62); // ~ -35 derajat
    ctx.fillStyle = "#000000";
    ctx.font = "9.5px Calibri, Arial, sans-serif";
    ctx.textAlign = "right";
    ctx.textBaseline = "middle";
    ctx.fillText(truncateLabel(label, 28), 0, 0);
    ctx.restore();
  });

  return canvas.toDataURL("image/png");
}

const thinBorder: Partial<ExcelJS.Borders> = {
  top: { style: "thin", color: { argb: "FF000000" } },
  left: { style: "thin", color: { argb: "FF000000" } },
  bottom: { style: "thin", color: { argb: "FF000000" } },
  right: { style: "thin", color: { argb: "FF000000" } },
};

function solidFill(argb: string): ExcelJS.Fill {
  return { type: "pattern", pattern: "solid", fgColor: { argb } };
}

export async function exportLegerExcel(
  params: ExportLegerParams,
): Promise<void> {
  const {
    settings,
    cls,
    students,
    subjects,
    gradesByStudentSubject,
    waliKelas,
  } = params;

  const prepared = prepareSubjects(subjects);
  const nonMulokCount = prepared.filter((p) => !p.isMulok).length;
  const mulokCount = prepared.filter((p) => p.isMulok).length;
  const totalSubj = prepared.length;
  const hasMulok = mulokCount > 0;

  if (totalSubj === 0) {
    throw new Error("Belum ada mata pelajaran aktif untuk kelas ini.");
  }

  const sObj = settings as unknown as Record<string, unknown>;
  const namaSekolah = readStringField(sObj, ["namaSekolah", "schoolName"], "-");
  const namaKepsek = readStringField(
    sObj,
    ["namaKepalaSekolah", "kepalaSekolah", "namaKepsek"],
    "",
  );
  const nipKepsek = readStringField(
    sObj,
    ["nipKepalaSekolah", "nipKepsek"],
    "-",
  );
  const kota = readStringField(
    sObj,
    ["kota", "kabupaten", "tempatRapor", "tempatCetak", "kecamatan"],
    "",
  );
  const rawTanggal = readStringField(
    sObj,
    ["tanggalRapor", "tanggalCetak", "tglRapor"],
    "",
  );
  const tanggalLabel = rawTanggal
    ? formatTanggalIndo(rawTanggal)
    : new Intl.DateTimeFormat("id-ID", {
        day: "numeric",
        month: "long",
        year: "numeric",
      }).format(new Date());
  const tempatTanggal = kota ? `${kota}, ${tanggalLabel}` : tanggalLabel;
  const semesterNum = settings.semester === "Genap" ? "2" : "1";
  const kelasRoman = toRomanClass(cls.tingkat, cls.namaKelas);

  const workbook = new ExcelJS.Workbook();
  workbook.creator = "Aplikasi Rapor SD";
  workbook.created = new Date();

  const sheet = workbook.addWorksheet("Rekap Nilai", {
    views: [{ showGridLines: true }],
    pageSetup: {
      orientation: "landscape",
      paperSize: 9, // A4
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 1,
      margins: {
        left: 0.3,
        right: 0.3,
        top: 0.35,
        bottom: 0.35,
        header: 0.15,
        footer: 0.15,
      },
    },
  });

  const colFirstSubj = 3;
  const colLastSubj = colFirstSubj + totalSubj - 1;
  const colJumlah = colLastSubj + 1;
  const colRata = colJumlah + 1;
  const colRank = colJumlah + 2;
  const lastCol = colRank;

  const firstSubjLetter = colToLetter(colFirstSubj);
  const lastSubjLetter = colToLetter(colLastSubj);
  const rataColLetter = colToLetter(colRata);

  // Atur lebar kolom
  sheet.getColumn(1).width = 4.8;
  sheet.getColumn(2).width = 29;
  for (let c = colFirstSubj; c <= colLastSubj; c++) {
    sheet.getColumn(c).width = 13.5;
  }
  sheet.getColumn(colJumlah).width = 7.5;
  sheet.getColumn(colRata).width = 8.5;
  sheet.getColumn(colRank).width = 7.5;

  // Baris 1: Judul Utama
  sheet.mergeCells(1, 1, 1, lastCol);
  const titleCell = sheet.getCell(1, 1);
  titleCell.value = "R E K A P   N I L A I   S I S W A";
  titleCell.font = { name: "Calibri", size: 14, bold: true };
  titleCell.alignment = { horizontal: "center", vertical: "middle" };
  sheet.getRow(1).height = 24;

  // Baris 2-3: Identitas Sekolah & Semester
  const midCol = Math.max(4, Math.floor(lastCol / 2));
  const rightValStart = Math.max(midCol + 2, lastCol - 1);
  const rightLabelStart = Math.max(midCol + 1, rightValStart - 2);

  sheet.mergeCells(2, 1, 2, 2);
  sheet.getCell(2, 1).value = "Nama Sekolah";
  sheet.getCell(2, 1).font = { name: "Calibri", size: 10, bold: true };
  sheet.mergeCells(2, 3, 2, midCol);
  sheet.getCell(2, 3).value = `: ${namaSekolah}`;
  sheet.getCell(2, 3).font = { name: "Calibri", size: 10, bold: true };

  sheet.mergeCells(2, rightLabelStart, 2, rightValStart - 1);
  sheet.getCell(2, rightLabelStart).value = "Semester";
  sheet.getCell(2, rightLabelStart).font = {
    name: "Calibri",
    size: 10,
    bold: true,
  };
  sheet.mergeCells(2, rightValStart, 2, lastCol);
  sheet.getCell(2, rightValStart).value = `: ${semesterNum}`;
  sheet.getCell(2, rightValStart).font = {
    name: "Calibri",
    size: 10,
    bold: true,
  };
  sheet.getRow(2).height = 17;

  sheet.mergeCells(3, 1, 3, 2);
  sheet.getCell(3, 1).value = "Kelas";
  sheet.getCell(3, 1).font = { name: "Calibri", size: 10, bold: true };
  sheet.mergeCells(3, 3, 3, midCol);
  sheet.getCell(3, 3).value = `: ${kelasRoman}`;
  sheet.getCell(3, 3).font = { name: "Calibri", size: 10, bold: true };

  sheet.mergeCells(3, rightLabelStart, 3, rightValStart - 1);
  sheet.getCell(3, rightLabelStart).value = "Tahun Pelajaran";
  sheet.getCell(3, rightLabelStart).font = {
    name: "Calibri",
    size: 10,
    bold: true,
  };
  sheet.mergeCells(3, rightValStart, 3, lastCol);
  sheet.getCell(3, rightValStart).value = `: ${settings.tahunAjaran}`;
  sheet.getCell(3, rightValStart).font = {
    name: "Calibri",
    size: 10,
    bold: true,
  };
  sheet.getRow(3).height = 17;

  // Header Tabel (4 baris bila ada Muatan Lokal, 3 baris bila tidak ada)
  const headerTopRow = 4;
  const headerBottomRow = hasMulok ? 7 : 6;
  const nilaiAkhirRow = headerBottomRow;
  const firstDataRow = headerBottomRow + 1;

  sheet.getRow(headerTopRow).height = 20;
  if (hasMulok) {
    sheet.getRow(5).height = 20;
    sheet.getRow(6).height = 42;
    sheet.getRow(7).height = 19;
  } else {
    sheet.getRow(5).height = 54;
    sheet.getRow(6).height = 19;
  }

  // NO
  sheet.mergeCells(headerTopRow, 1, headerBottomRow, 1);
  const noHead = sheet.getCell(headerTopRow, 1);
  noHead.value = "NO";
  noHead.font = { name: "Calibri", size: 10, bold: true };
  noHead.fill = solidFill("FF00B0F0");
  noHead.alignment = { horizontal: "center", vertical: "middle" };

  // NAMA SISWA
  sheet.mergeCells(headerTopRow, 2, headerBottomRow, 2);
  const nameHead = sheet.getCell(headerTopRow, 2);
  nameHead.value = "NAMA SISWA";
  nameHead.font = { name: "Calibri", size: 11, bold: true };
  nameHead.fill = solidFill("FF00B0F0");
  nameHead.alignment = { horizontal: "center", vertical: "middle" };

  // CAPAIAN MATA PELAJARAN
  sheet.mergeCells(headerTopRow, colFirstSubj, headerTopRow, colLastSubj);
  const capaianHead = sheet.getCell(headerTopRow, colFirstSubj);
  capaianHead.value = "C A P A I A N   M A T A   P E L A J A R A N";
  capaianHead.font = { name: "Calibri", size: 10.5, bold: true, italic: true };
  capaianHead.fill = solidFill("FF66EE33");
  capaianHead.alignment = { horizontal: "center", vertical: "middle" };

  // JUMLAH, RATA-RATA, RANKING (teks vertikal -90°)
  const sideHeaders: { col: number; label: string; color: string }[] = [
    { col: colJumlah, label: "JUMLAH", color: "FF00B0F0" },
    { col: colRata, label: "RATA-RATA", color: "FF33FF33" },
    { col: colRank, label: "RANKING", color: "FFFFC000" },
  ];
  for (const h of sideHeaders) {
    sheet.mergeCells(headerTopRow, h.col, headerBottomRow, h.col);
    const cell = sheet.getCell(headerTopRow, h.col);
    cell.value = h.label;
    cell.font = { name: "Calibri", size: 10, bold: true };
    cell.fill = solidFill(h.color);
    cell.alignment = {
      horizontal: "center",
      vertical: "middle",
      textRotation: -90,
    };
  }

  // Isi nama mapel (tanpa Seni Pilihan; langsung Seni Budaya; Mulok dinamis)
  if (hasMulok) {
    for (let i = 0; i < nonMulokCount; i++) {
      const col = colFirstSubj + i;
      const item = prepared[i];
      sheet.mergeCells(5, col, 6, col);
      const cell = sheet.getCell(5, col);
      cell.value = item.displayName;
      cell.font = { name: "Calibri", size: 9 };
      cell.fill = solidFill(item.headerColor);
      cell.alignment = {
        horizontal: "center",
        vertical: "middle",
        wrapText: true,
      };
    }

    const mulokStartCol = colFirstSubj + nonMulokCount;
    const mulokEndCol = colLastSubj;
    sheet.mergeCells(5, mulokStartCol, 5, mulokEndCol);
    const mulokGroup = sheet.getCell(5, mulokStartCol);
    mulokGroup.value = "Muatan Lokal";
    mulokGroup.font = { name: "Calibri", size: 10, bold: true, italic: true };
    mulokGroup.fill = solidFill("FFF7E6F0");
    mulokGroup.alignment = { horizontal: "center", vertical: "middle" };

    for (let j = 0; j < mulokCount; j++) {
      const col = mulokStartCol + j;
      const item = prepared[nonMulokCount + j];
      const cell = sheet.getCell(6, col);
      cell.value = item.displayName;
      cell.font = { name: "Calibri", size: 9 };
      cell.fill = solidFill(item.headerColor);
      cell.alignment = {
        horizontal: "center",
        vertical: "middle",
        wrapText: true,
      };
    }
  } else {
    prepared.forEach((item, i) => {
      const col = colFirstSubj + i;
      const cell = sheet.getCell(5, col);
      cell.value = item.displayName;
      cell.font = { name: "Calibri", size: 9 };
      cell.fill = solidFill(item.headerColor);
      cell.alignment = {
        horizontal: "center",
        vertical: "middle",
        wrapText: true,
      };
    });
  }

  // Baris NILAI AKHIR
  sheet.mergeCells(nilaiAkhirRow, colFirstSubj, nilaiAkhirRow, colLastSubj);
  const naHead = sheet.getCell(nilaiAkhirRow, colFirstSubj);
  naHead.value = "N I L A I   A K H I R";
  naHead.font = { name: "Calibri", size: 10, bold: true };
  naHead.fill = solidFill("FF33EE00");
  naHead.alignment = { horizontal: "center", vertical: "middle" };

  // Border penuh untuk header tabel
  for (let r = headerTopRow; r <= headerBottomRow; r++) {
    for (let c = 1; c <= lastCol; c++) {
      sheet.getCell(r, c).border = thinBorder;
    }
  }

  // Hitung nilai per siswa terlebih dahulu untuk cached result & ranking
  const studentScoresMatrix: (number | null)[][] = students.map((student) => {
    const gMap = gradesByStudentSubject[student.id] || {};
    return prepared.map((item) => {
      const na = gMap[item.subject.id]?.nilaiAkhir;
      return typeof na === "number" && Number.isFinite(na) ? na : null;
    });
  });

  const studentSums = studentScoresMatrix.map((row) =>
    row.reduce<number>((acc, v) => acc + (v ?? 0), 0),
  );
  const studentCounts = studentScoresMatrix.map(
    (row) => row.filter((v) => v !== null).length,
  );
  const studentAvgs = studentScoresMatrix.map((_, idx) =>
    studentCounts[idx] > 0 ? studentSums[idx] / studentCounts[idx] : null,
  );
  const studentRanks = computeCompetitionRanks(studentAvgs);

  const lastDataRow = firstDataRow + Math.max(students.length, 1) - 1;

  // Baris Data Siswa
  students.forEach((student, idx) => {
    const r = firstDataRow + idx;
    sheet.getRow(r).height = 18;

    const cNo = sheet.getCell(r, 1);
    cNo.value = idx + 1;
    cNo.font = { name: "Calibri", size: 10 };
    cNo.alignment = { horizontal: "center", vertical: "middle" };
    cNo.border = thinBorder;

    const cNama = sheet.getCell(r, 2);
    cNama.value = student.namaLengkap;
    cNama.font = { name: "Calibri", size: 10 };
    cNama.alignment = { horizontal: "left", vertical: "middle" };
    cNama.border = thinBorder;

    studentScoresMatrix[idx].forEach((score, sIdx) => {
      const cell = sheet.getCell(r, colFirstSubj + sIdx);
      cell.value = score !== null ? score : null;
      cell.font = { name: "Calibri", size: 10 };
      cell.alignment = { horizontal: "center", vertical: "middle" };
      cell.border = thinBorder;
    });

    const cSum = sheet.getCell(r, colJumlah);
    cSum.value = {
      formula: `IF(COUNT(${firstSubjLetter}${r}:${lastSubjLetter}${r})=0,0,SUM(${firstSubjLetter}${r}:${lastSubjLetter}${r}))`,
      result: studentSums[idx],
    };
    cSum.font = { name: "Calibri", size: 10, bold: true, italic: true };
    cSum.alignment = { horizontal: "center", vertical: "middle" };
    cSum.border = thinBorder;

    const cAvg = sheet.getCell(r, colRata);
    cAvg.value = {
      formula: `IFERROR(AVERAGE(${firstSubjLetter}${r}:${lastSubjLetter}${r}),0)`,
      result: studentAvgs[idx] ?? 0,
    };
    cAvg.numFmt = "0.00";
    cAvg.font = { name: "Calibri", size: 10, bold: true, italic: true };
    cAvg.alignment = { horizontal: "center", vertical: "middle" };
    cAvg.border = thinBorder;

    const cRank = sheet.getCell(r, colRank);
    cRank.value = {
      formula: `IF(COUNT(${firstSubjLetter}${r}:${lastSubjLetter}${r})=0,"",RANK(${rataColLetter}${r},$${rataColLetter}$${firstDataRow}:$${rataColLetter}$${lastDataRow},0))`,
      result: studentRanks[idx],
    };
    cRank.font = { name: "Calibri", size: 10, bold: true };
    cRank.fill = solidFill("FF99FF66");
    cRank.alignment = { horizontal: "center", vertical: "middle" };
    cRank.border = thinBorder;
  });

  // Baris Ringkasan: Jumlah, Rata-rata Kelas, Daya Serap, Nilai Terbesar, Nilai Terkecil
  const summaryLabels = [
    { label: "Jumlah", italic: false, numFmt: undefined as string | undefined },
    { label: "Rata-rata Kelas", italic: true, numFmt: "0.00" },
    { label: "Daya Serap", italic: true, numFmt: "0%" },
    { label: "Nilai Terbesar", italic: true, numFmt: undefined },
    { label: "Nilai Terkecil", italic: true, numFmt: undefined },
  ];

  const rowJumlah = lastDataRow + 1;
  const rowRata = lastDataRow + 2;
  const rowDaya = lastDataRow + 3;
  const rowMax = lastDataRow + 4;
  const rowMin = lastDataRow + 5;

  summaryLabels.forEach((info, offset) => {
    const r = rowJumlah + offset;
    sheet.getRow(r).height = 17;
    sheet.mergeCells(r, 1, r, 2);
    const lblCell = sheet.getCell(r, 1);
    lblCell.value = info.label;
    lblCell.font = { name: "Calibri", size: 10, bold: true };
    lblCell.alignment = { horizontal: "left", vertical: "middle" };
    sheet.getCell(r, 1).border = thinBorder;
    sheet.getCell(r, 2).border = thinBorder;
  });

  const chartLabels: string[] = [];
  const chartValues: number[] = [];

  prepared.forEach((item, sIdx) => {
    const col = colFirstSubj + sIdx;
    const L = colToLetter(col);
    const validScores = studentScoresMatrix
      .map((row) => row[sIdx])
      .filter((v): v is number => v !== null && Number.isFinite(v));

    const sumVal = validScores.reduce((a, b) => a + b, 0);
    const avgVal = validScores.length > 0 ? sumVal / validScores.length : 0;
    const maxVal = validScores.length > 0 ? Math.max(...validScores) : "";
    const minVal = validScores.length > 0 ? Math.min(...validScores) : "";

    chartLabels.push(item.displayName);
    chartValues.push(validScores.length > 0 ? Math.round(avgVal) : 0);

    const cJ = sheet.getCell(rowJumlah, col);
    cJ.value = {
      formula: `SUM(${L}${firstDataRow}:${L}${lastDataRow})`,
      result: sumVal,
    };
    cJ.font = { name: "Calibri", size: 10, bold: true };
    cJ.alignment = { horizontal: "center", vertical: "middle" };
    cJ.border = thinBorder;

    const cR = sheet.getCell(rowRata, col);
    cR.value = {
      formula: `IFERROR(AVERAGE(${L}${firstDataRow}:${L}${lastDataRow}),0)`,
      result: avgVal,
    };
    cR.numFmt = "0.00";
    cR.font = { name: "Calibri", size: 10, bold: true, italic: true };
    cR.alignment = { horizontal: "center", vertical: "middle" };
    cR.border = thinBorder;

    const cD = sheet.getCell(rowDaya, col);
    cD.value = {
      formula: `IFERROR(${L}${rowRata}/100,0)`,
      result: avgVal / 100,
    };
    cD.numFmt = "0%";
    cD.font = { name: "Calibri", size: 10, bold: true, italic: true };
    cD.alignment = { horizontal: "center", vertical: "middle" };
    cD.border = thinBorder;

    const cMax = sheet.getCell(rowMax, col);
    cMax.value = {
      formula: `IF(COUNT(${L}${firstDataRow}:${L}${lastDataRow})=0,"",MAX(${L}${firstDataRow}:${L}${lastDataRow}))`,
      result: maxVal,
    };
    cMax.font = { name: "Calibri", size: 10, bold: true, italic: true };
    cMax.alignment = { horizontal: "center", vertical: "middle" };
    cMax.border = thinBorder;

    const cMin = sheet.getCell(rowMin, col);
    cMin.value = {
      formula: `IF(COUNT(${L}${firstDataRow}:${L}${lastDataRow})=0,"",MIN(${L}${firstDataRow}:${L}${lastDataRow}))`,
      result: minVal,
    };
    cMin.font = { name: "Calibri", size: 10, bold: true, italic: true };
    cMin.alignment = { horizontal: "center", vertical: "middle" };
    cMin.border = thinBorder;
  });

  // Sisipkan GRAFIK DAYA SERAP (PNG dari HTML Canvas)
  const chartStartRow = rowMin + 2;
  const chartWidthPx = Math.max(760, Math.min(1150, lastCol * 78));
  const chartHeightPx = 310;
  const chartDataUrl = renderDayaSerapChart(
    chartLabels,
    chartValues,
    chartWidthPx,
    chartHeightPx,
  );

  // Sediakan 16 baris kosong berheight tetap agar tanda tangan tidak bertumpuk dengan grafik
  for (let r = chartStartRow; r < chartStartRow + 16; r++) {
    sheet.getRow(r).height = 15.5;
  }

  if (chartDataUrl) {
    const rawBase64 = chartDataUrl.replace(/^data:image\/png;base64,/, "");
    const imageId = workbook.addImage({
      base64: rawBase64,
      extension: "png",
    });
    sheet.addImage(imageId, {
      tl: { col: 0, row: chartStartRow - 1 },
      ext: { width: chartWidthPx, height: chartHeightPx },
      editAs: "oneCell",
    });
  }

  // Blok Tanda Tangan
  const sigStartRow = chartStartRow + 17;
  const sigRightCol = Math.max(3, Math.ceil(lastCol * 0.65));

  sheet.getCell(sigStartRow, 1).value = "Mengetahui,";
  sheet.getCell(sigStartRow, 1).font = { name: "Calibri", size: 10.5 };
  sheet.getCell(sigStartRow, sigRightCol).value = tempatTanggal;
  sheet.getCell(sigStartRow, sigRightCol).font = {
    name: "Calibri",
    size: 10.5,
  };

  sheet.getCell(sigStartRow + 1, 1).value = "Kepala Sekolah";
  sheet.getCell(sigStartRow + 1, 1).font = { name: "Calibri", size: 10.5 };
  sheet.getCell(sigStartRow + 1, sigRightCol).value = "Guru Kelas,";
  sheet.getCell(sigStartRow + 1, sigRightCol).font = {
    name: "Calibri",
    size: 10.5,
  };

  sheet.getRow(sigStartRow + 2).height = 18;
  sheet.getRow(sigStartRow + 3).height = 18;
  sheet.getRow(sigStartRow + 4).height = 18;

  const kepsekNameCell = sheet.getCell(sigStartRow + 5, 1);
  kepsekNameCell.value =
    namaKepsek || "........................................";
  kepsekNameCell.font = {
    name: "Calibri",
    size: 10.5,
    bold: true,
    underline: true,
  };

  const kepsekNipCell = sheet.getCell(sigStartRow + 6, 1);
  kepsekNipCell.value = `NIP. ${nipKepsek || "-"}`;
  kepsekNipCell.font = { name: "Calibri", size: 10.5 };

  const waliNameCell = sheet.getCell(sigStartRow + 5, sigRightCol);
  waliNameCell.value =
    waliKelas.nama || "........................................";
  waliNameCell.font = {
    name: "Calibri",
    size: 10.5,
    bold: true,
    underline: true,
  };

  const waliNipCell = sheet.getCell(sigStartRow + 6, sigRightCol);
  waliNipCell.value = `NIP. ${waliKelas.nip || "-"}`;
  waliNipCell.font = { name: "Calibri", size: 10.5 };

  // Unduh file .xlsx
  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  const url = URL.createObjectURL(blob);
  const taSafe = settings.tahunAjaran.replace(/[\/\s]+/g, "-");
  const classSafe = cls.namaKelas.replace(/[\/\s]+/g, "-");
  const link = document.createElement("a");
  link.href = url;
  link.download = `Leger_${classSafe}_${taSafe}_${settings.semester}.xlsx`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
