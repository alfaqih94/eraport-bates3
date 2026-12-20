"use client";

import { useState } from "react";
import {
  ClassData,
  ClassReportData,
  GradeData,
  SchoolSettings,
  StudentData,
  SubjectData,
} from "@/types";
import {
  formatAlamatSekolah,
  formatTTLSiswa,
  formatTanggalIndonesia,
} from "@/lib/reports";

export interface RaporDocumentProps {
  settings: SchoolSettings;
  cls: ClassData;
  student: StudentData;
  subjects: SubjectData[];
  gradesBySubject: Record<string, GradeData>;
  report: ClassReportData | null;
  waliKelas: { nama: string; nip?: string } | null;
  showKop: boolean;
  showIdentitas: boolean;
  paperSize: "A4" | "F4";
  isLastStudent?: boolean;
}

export default function RaporDocument({
  settings,
  cls,
  student,
  subjects,
  gradesBySubject,
  report,
  waliKelas,
  showKop,
  showIdentitas,
  paperSize,
  isLastStudent = true,
}: RaporDocumentProps) {
  const [failedLogoSrc, setFailedLogoSrc] = useState<string | null>(null);

  const wajibSubjects = subjects.filter((s) => s.kelompok === "Wajib");
  const mulokSubjects = subjects.filter((s) => s.kelompok === "Muatan Lokal");

  const alamatSekolah = formatAlamatSekolah(settings);
  const tempatPenetapan =
    (settings.tempatRapor || settings.kabupatenKota || "").trim() ||
    "....................";
  const tanggalRapor = formatTanggalIndonesia(settings.tanggalRapor);
  const tanggalIdentitas = settings.tanggalIdentitas?.trim()
    ? formatTanggalIndonesia(settings.tanggalIdentitas.trim())
    : tanggalRapor;
  const semesterLabel =
    settings.semester === "Ganjil" ? "1 (Ganjil)" : "2 (Genap)";

  const ekskulList = report?.ekstrakurikuler || [];
  const sakit = report?.sakit ?? 0;
  const izin = report?.izin ?? 0;
  const alfa = report?.alfa ?? 0;
  const catatanWali = (report?.catatanWali || "").trim();
  const keputusanNaik = (report?.keputusanNaik || "").trim();
  const showKeputusan = settings.semester === "Genap" || Boolean(keputusanNaik);

  // Kunci ketat: Cover, Identitas 1 & Identitas 2 HANYA untuk Kelas 1
  const showFrontPages = showIdentitas && cls.tingkat === 1;
  const resolvedLogo = settings.logoUrl?.trim() || "/logo-tut-wuri.png";
  const showLogo = failedLogoSrc !== resolvedLogo;

  const nisnNis = `${student.nisn?.trim() || "-"}/${student.nis?.trim() || "-"}`;
  const ttlSiswa = formatTTLSiswa(student.tempatLahir, student.tanggalLahir);
  const jenisKelaminLabel =
    student.jenisKelamin === "L"
      ? "Laki-laki"
      : student.jenisKelamin === "P"
        ? "Perempuan"
        : "";

  const sheetWidthClass =
    paperSize === "F4" ? "max-w-[215mm]" : "max-w-[210mm]";
  const frontSheetHeightClass =
    paperSize === "F4" ? "min-h-[300mm]" : "min-h-[270mm]";
  const frontSheetClass = `rapor-front-sheet rapor-page-break mx-auto mb-6 flex w-full flex-col border border-slate-300 bg-white p-[14mm] font-serif text-black shadow-md sm:p-[18mm] print:mb-0 ${sheetWidthClass} ${frontSheetHeightClass}`;

  const renderGradeRow = (sub: SubjectData, num: number) => {
    const grade = gradesBySubject[sub.id];
    const hasTop = Boolean(grade?.deskripsiTertinggi?.trim());
    const hasLow = Boolean(grade?.deskripsiTerendah?.trim());

    return (
      <tr key={sub.id} className="align-top">
        <td className="border border-black px-2 py-1.5 text-center">{num}</td>
        <td className="border border-black px-2.5 py-1.5">{sub.namaMapel}</td>
        <td className="border border-black px-2 py-1.5 text-center font-semibold">
          {grade?.nilaiAkhir !== null && grade?.nilaiAkhir !== undefined
            ? grade.nilaiAkhir
            : "-"}
        </td>
        <td className="border border-black px-2.5 py-1.5 text-[10.5px] leading-snug">
          {hasTop || hasLow ? (
            <div className="space-y-1">
              {hasTop && <p>{grade!.deskripsiTertinggi}</p>}
              {hasLow && <p>{grade!.deskripsiTerendah}</p>}
            </div>
          ) : (
            <span className="text-slate-500 italic">-</span>
          )}
        </td>
      </tr>
    );
  };

  return (
    <div className="text-black">
      {/* Halaman 1–3: Khusus Kelas 1 (Cover, Identitas 1, Identitas 2) */}
      {showFrontPages && (
        <>
          {/* ========== HALAMAN 1: COVER ========== */}
          <section data-paper={paperSize} className={frontSheetClass}>
            <div className="mt-8 flex flex-col items-center text-center">
              {showLogo && (
                <img
                  src={resolvedLogo}
                  alt="Logo Tut Wuri Handayani"
                  onError={() => setFailedLogoSrc(resolvedLogo)}
                  className="mb-8 h-28 w-28 object-contain"
                />
              )}

              <div className="space-y-1 text-[16pt] leading-tight font-bold tracking-wide uppercase">
                <p className="tracking-[0.22em]">RAPOR</p>
                <p>PESERTA DIDIK</p>
                <p>SEKOLAH DASAR</p>
                <p>(SD)</p>
              </div>
            </div>

            <div className="my-auto flex flex-col items-center gap-8 py-10">
              <div className="w-full max-w-[135mm] text-center">
                <p className="mb-2 text-[12pt]">Nama Peserta Didik :</p>
                <div className="flex min-h-[12mm] items-center justify-center border border-black px-4 py-2 text-[13pt] font-bold tracking-wide uppercase break-words">
                  {student.namaLengkap || "-"}
                </div>
              </div>

              <div className="w-full max-w-[135mm] text-center">
                <p className="mb-2 text-[12pt]">NISN/NIS</p>
                <div className="flex min-h-[12mm] items-center justify-center border border-black px-4 py-2 text-[13pt] font-bold tracking-wide">
                  {nisnNis}
                </div>
              </div>
            </div>

            <div className="mt-auto pb-4 text-center text-[13pt] leading-snug font-bold uppercase">
              <p>KEMENTERIAN PENDIDIKAN DAN KEBUDAYAAN</p>
              <p>REPUBLIK INDONESIA</p>
            </div>
          </section>

          {/* ========== HALAMAN 2: IDENTITAS 1 (SEKOLAH) ========== */}
          <section data-paper={paperSize} className={frontSheetClass}>
            <div className="mt-8 mb-14 text-center text-[15pt] leading-tight font-bold uppercase">
              <p className="tracking-[0.2em]">RAPOR</p>
              <p>PESERTA DIDIK</p>
              <p>SEKOLAH DASAR ( SD )</p>
            </div>

            <table className="w-full border-collapse text-[12pt] leading-[2.25]">
              <tbody>
                {[
                  ["Nama Sekolah", settings.namaSekolah?.trim() || ""],
                  ["NPSN", settings.npsn?.trim() || ""],
                  ["Alamat Sekolah", settings.alamat?.trim() || ""],
                  ["Kode Pos", settings.kodePos?.trim() || ""],
                  ["Desa/Kelurahan", settings.desaKelurahan?.trim() || ""],
                  ["Kecamatan", settings.kecamatan?.trim() || ""],
                  ["Kabupaten/Kota", settings.kabupatenKota?.trim() || ""],
                  ["Provinsi", settings.provinsi?.trim() || ""],
                  ["Website", (settings.website || "").trim()],
                  ["E-mail", (settings.email || "").trim()],
                ].map(([label, value]) => (
                  <tr key={label} className="align-top">
                    <td className="w-[34%] py-0.5">{label}</td>
                    <td className="w-[4%] py-0.5 text-center">:</td>
                    <td className="w-[62%] py-0.5 break-words">{value}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>

          {/* ========== HALAMAN 3: IDENTITAS 2 (PESERTA DIDIK) ========== */}
          <section data-paper={paperSize} className={frontSheetClass}>
            <h2 className="mt-2 mb-7 text-center text-[14pt] font-bold tracking-wide uppercase">
              IDENTITAS PESERTA DIDIK
            </h2>

            <table className="w-full border-collapse text-[11pt] leading-[1.65]">
              <tbody>
                <tr className="align-top">
                  <td className="w-[35%] py-0.5">Nama Peserta Didik</td>
                  <td className="w-[4%] py-0.5 text-center">:</td>
                  <td className="w-[61%] py-0.5 uppercase break-words">
                    {student.namaLengkap || ""}
                  </td>
                </tr>
                <tr className="align-top">
                  <td className="py-0.5">NISN/NIS</td>
                  <td className="py-0.5 text-center">:</td>
                  <td className="py-0.5">{nisnNis}</td>
                </tr>
                <tr className="align-top">
                  <td className="py-0.5">Tempat, Tanggal Lahir</td>
                  <td className="py-0.5 text-center">:</td>
                  <td className="py-0.5">{ttlSiswa === "-" ? "" : ttlSiswa}</td>
                </tr>
                <tr className="align-top">
                  <td className="py-0.5">Jenis Kelamin</td>
                  <td className="py-0.5 text-center">:</td>
                  <td className="py-0.5">{jenisKelaminLabel}</td>
                </tr>
                <tr className="align-top">
                  <td className="py-0.5">Agama</td>
                  <td className="py-0.5 text-center">:</td>
                  <td className="py-0.5">{student.agama || ""}</td>
                </tr>
                <tr className="align-top">
                  <td className="py-0.5">Pendidikan sebelumnya</td>
                  <td className="py-0.5 text-center">:</td>
                  <td className="py-0.5">
                    {student.pendidikanSebelumnya?.trim() || ""}
                  </td>
                </tr>
                <tr className="align-top">
                  <td className="py-0.5">Alamat Peserta Didik</td>
                  <td className="py-0.5 text-center">:</td>
                  <td className="py-0.5 break-words">
                    {student.alamat?.trim() || ""}
                  </td>
                </tr>

                <tr>
                  <td colSpan={3} className="pt-2.5 pb-0.5 font-normal">
                    Nama Orang Tua
                  </td>
                </tr>
                <tr className="align-top">
                  <td className="py-0.5">Ayah</td>
                  <td className="py-0.5 text-center">:</td>
                  <td className="py-0.5 break-words">
                    {student.namaAyah?.trim() || ""}
                  </td>
                </tr>
                <tr className="align-top">
                  <td className="py-0.5">Ibu</td>
                  <td className="py-0.5 text-center">:</td>
                  <td className="py-0.5 break-words">
                    {student.namaIbu?.trim() || ""}
                  </td>
                </tr>

                <tr>
                  <td colSpan={3} className="pt-2.5 pb-0.5 font-normal">
                    Pekerjaan Orang Tua
                  </td>
                </tr>
                <tr className="align-top">
                  <td className="py-0.5">Ayah</td>
                  <td className="py-0.5 text-center">:</td>
                  <td className="py-0.5 break-words">
                    {student.pekerjaanAyah?.trim() || ""}
                  </td>
                </tr>
                <tr className="align-top">
                  <td className="py-0.5">Ibu</td>
                  <td className="py-0.5 text-center">:</td>
                  <td className="py-0.5 break-words">
                    {student.pekerjaanIbu?.trim() || ""}
                  </td>
                </tr>

                <tr>
                  <td colSpan={3} className="pt-2.5 pb-0.5 font-normal">
                    Alamat Orang Tua
                  </td>
                </tr>
                <tr className="align-top">
                  <td className="py-0.5">Jalan</td>
                  <td className="py-0.5 text-center">:</td>
                  <td className="py-0.5 break-words">
                    {student.alamatOrtuJalan?.trim() ||
                      student.alamat?.trim() ||
                      ""}
                  </td>
                </tr>
                <tr className="align-top">
                  <td className="py-0.5">Kelurahan/Desa</td>
                  <td className="py-0.5 text-center">:</td>
                  <td className="py-0.5">
                    {student.alamatOrtuDesa?.trim() || ""}
                  </td>
                </tr>
                <tr className="align-top">
                  <td className="py-0.5">Kecamatan</td>
                  <td className="py-0.5 text-center">:</td>
                  <td className="py-0.5">
                    {student.alamatOrtuKecamatan?.trim() || ""}
                  </td>
                </tr>
                <tr className="align-top">
                  <td className="py-0.5">Kabupaten/Kota</td>
                  <td className="py-0.5 text-center">:</td>
                  <td className="py-0.5">
                    {student.alamatOrtuKabupaten?.trim() || ""}
                  </td>
                </tr>
                <tr className="align-top">
                  <td className="py-0.5">Provinsi</td>
                  <td className="py-0.5 text-center">:</td>
                  <td className="py-0.5">
                    {student.alamatOrtuProvinsi?.trim() || ""}
                  </td>
                </tr>

                <tr>
                  <td colSpan={3} className="pt-2.5 pb-0.5 font-normal">
                    Wali Peserta Didik
                  </td>
                </tr>
                <tr className="align-top">
                  <td className="py-0.5">Nama</td>
                  <td className="py-0.5 text-center">:</td>
                  <td className="py-0.5 break-words">
                    {student.namaWali?.trim() || "-"}
                  </td>
                </tr>
                <tr className="align-top">
                  <td className="py-0.5">Pekerjaan</td>
                  <td className="py-0.5 text-center">:</td>
                  <td className="py-0.5 break-words">
                    {student.pekerjaanWali?.trim() || "-"}
                  </td>
                </tr>
                <tr className="align-top">
                  <td className="py-0.5">Alamat</td>
                  <td className="py-0.5 text-center">:</td>
                  <td className="py-0.5 break-words">
                    {student.alamatWali?.trim() || "-"}
                  </td>
                </tr>
              </tbody>
            </table>

            {/* Kotak Pas Foto 3x4 + Tanda Tangan Kepala Sekolah */}
            <div className="mt-auto flex items-end justify-end gap-12 pt-8 pb-2">
              <div className="flex h-[38mm] w-[29mm] shrink-0 flex-col items-center justify-center border border-black text-center text-[9pt] text-slate-400 print:text-transparent">
                <span>Pas Foto</span>
                <span>3 × 4</span>
              </div>

              <div className="min-w-[68mm] text-[11pt] leading-[1.45]">
                <p>
                  {tempatPenetapan}, {tanggalIdentitas}
                </p>
                <p>Kepala Sekolah,</p>
                <div className="h-[18mm]" />
                <p className="font-bold underline underline-offset-2">
                  {settings.kepalaSekolah || ".............................."}
                </p>
                <p>NIP. {settings.nipKepsek || "-"}</p>
              </div>
            </div>
          </section>
        </>
      )}

      {/* Lembar Utama: Laporan Hasil Belajar */}
      <section
        className={`rapor-sheet ${
          !isLastStudent ? "rapor-page-break" : ""
        } mx-auto mb-6 w-full border border-slate-300 bg-white p-[10mm] font-sans text-[11.5px] leading-snug text-black shadow-md sm:p-[13mm] print:mb-0 ${sheetWidthClass}`}
      >
        {/* Kop Surat Opsional */}
        {showKop && (
          <div className="mb-3.5 border-b-[3px] border-double border-black pb-2 text-center">
            <h2 className="text-[15px] font-bold tracking-wide uppercase">
              {settings.namaSekolah || "SEKOLAH DASAR"}
            </h2>
            <p className="text-[10px]">
              {alamatSekolah}
              {settings.npsn ? ` | NPSN: ${settings.npsn}` : ""}
            </p>
          </div>
        )}

        {/* Judul Rapor */}
        <h2 className="mb-3.5 text-center text-[14px] font-bold tracking-wide uppercase">
          Laporan Hasil Belajar
        </h2>

        {/* Identitas Peserta Didik */}
        <div className="mb-3.5 grid grid-cols-12 gap-x-4 border-b border-black pb-2.5 text-[11px]">
          <div className="col-span-7">
            <table className="w-full border-collapse">
              <tbody>
                <tr className="align-top">
                  <td className="w-32 py-0.5">Nama Peserta Didik</td>
                  <td className="w-3 py-0.5">:</td>
                  <td className="py-0.5 font-bold uppercase">
                    {student.namaLengkap}
                  </td>
                </tr>
                <tr className="align-top">
                  <td className="py-0.5">NISN / NIS</td>
                  <td className="py-0.5">:</td>
                  <td className="py-0.5">
                    {student.nisn || "-"} / {student.nis || "-"}
                  </td>
                </tr>
                <tr className="align-top">
                  <td className="py-0.5">Nama Sekolah</td>
                  <td className="py-0.5">:</td>
                  <td className="py-0.5">{settings.namaSekolah || "-"}</td>
                </tr>
                <tr className="align-top">
                  <td className="py-0.5">Alamat Sekolah</td>
                  <td className="py-0.5">:</td>
                  <td className="py-0.5">{alamatSekolah}</td>
                </tr>
              </tbody>
            </table>
          </div>

          <div className="col-span-5">
            <table className="w-full border-collapse">
              <tbody>
                <tr className="align-top">
                  <td className="w-28 py-0.5">Kelas</td>
                  <td className="w-3 py-0.5">:</td>
                  <td className="py-0.5 font-semibold">{cls.namaKelas}</td>
                </tr>
                <tr className="align-top">
                  <td className="py-0.5">Fase</td>
                  <td className="py-0.5">:</td>
                  <td className="py-0.5">{cls.fase}</td>
                </tr>
                <tr className="align-top">
                  <td className="py-0.5">Semester</td>
                  <td className="py-0.5">:</td>
                  <td className="py-0.5">{semesterLabel}</td>
                </tr>
                <tr className="align-top">
                  <td className="py-0.5">Tahun Pelajaran</td>
                  <td className="py-0.5">:</td>
                  <td className="py-0.5">{settings.tahunAjaran || "-"}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        {/* Bagian A: Nilai Akademik */}
        <div className="mb-3.5">
          <h3 className="mb-1.5 text-[11.5px] font-bold">A. Nilai Akademik</h3>
          <table className="rapor-table w-full border-collapse border border-black text-[11px]">
            <thead>
              <tr className="bg-slate-100">
                <th className="w-9 border border-black px-2 py-1.5 text-center">
                  No
                </th>
                <th className="w-[30%] border border-black px-2.5 py-1.5 text-left">
                  Mata Pelajaran
                </th>
                <th className="w-16 border border-black px-2 py-1.5 text-center">
                  Nilai Akhir
                </th>
                <th className="border border-black px-2.5 py-1.5 text-left">
                  Capaian Kompetensi
                </th>
              </tr>
            </thead>
            <tbody>
              {subjects.length === 0 ? (
                <tr>
                  <td
                    colSpan={4}
                    className="border border-black px-3 py-2 text-center text-slate-500 italic"
                  >
                    Belum ada mata pelajaran untuk tingkat kelas ini.
                  </td>
                </tr>
              ) : (
                <>
                  {wajibSubjects.map((sub, idx) =>
                    renderGradeRow(sub, idx + 1),
                  )}
                  {mulokSubjects.length > 0 && (
                    <>
                      <tr className="bg-slate-50">
                        <td
                          colSpan={4}
                          className="border border-black px-2.5 py-1 text-[10.5px] font-bold"
                        >
                          Muatan Lokal
                        </td>
                      </tr>
                      {mulokSubjects.map((sub, idx) =>
                        renderGradeRow(sub, wajibSubjects.length + idx + 1),
                      )}
                    </>
                  )}
                </>
              )}
            </tbody>
          </table>
        </div>

        {/* Bagian B: Ekstrakurikuler */}
        <div className="rapor-avoid-break mb-3.5">
          <h3 className="mb-1.5 text-[11.5px] font-bold">B. Ekstrakurikuler</h3>
          <table className="rapor-table w-full border-collapse border border-black text-[11px]">
            <thead>
              <tr className="bg-slate-100">
                <th className="w-9 border border-black px-2 py-1 text-center">
                  No
                </th>
                <th className="w-[30%] border border-black px-2.5 py-1 text-left">
                  Kegiatan Ekstrakurikuler
                </th>
                <th className="w-24 border border-black px-2 py-1 text-center">
                  Predikat
                </th>
                <th className="border border-black px-2.5 py-1 text-left">
                  Keterangan
                </th>
              </tr>
            </thead>
            <tbody>
              {ekskulList.length === 0 ? (
                <tr>
                  <td className="border border-black px-2 py-1 text-center">
                    1
                  </td>
                  <td className="border border-black px-2.5 py-1">-</td>
                  <td className="border border-black px-2 py-1 text-center">
                    -
                  </td>
                  <td className="border border-black px-2.5 py-1">-</td>
                </tr>
              ) : (
                ekskulList.map((item, idx) => (
                  <tr key={`${item.nama}-${idx}`} className="align-top">
                    <td className="border border-black px-2 py-1 text-center">
                      {idx + 1}
                    </td>
                    <td className="border border-black px-2.5 py-1">
                      {item.nama || "-"}
                    </td>
                    <td className="border border-black px-2 py-1 text-center">
                      {item.predikat || "-"}
                    </td>
                    <td className="border border-black px-2.5 py-1">
                      {item.keterangan || "-"}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Bagian C: Ketidakhadiran */}
        <div className="rapor-avoid-break mb-3.5">
          <h3 className="mb-1.5 text-[11.5px] font-bold">C. Ketidakhadiran</h3>
          <table className="w-[52%] min-w-[240px] border-collapse border border-black text-[11px]">
            <tbody>
              <tr>
                <td className="w-[62%] border border-black px-2.5 py-1">
                  Sakit
                </td>
                <td className="border border-black px-2.5 py-1 text-center">
                  {sakit} hari
                </td>
              </tr>
              <tr>
                <td className="border border-black px-2.5 py-1">Izin</td>
                <td className="border border-black px-2.5 py-1 text-center">
                  {izin} hari
                </td>
              </tr>
              <tr>
                <td className="border border-black px-2.5 py-1">
                  Tanpa Keterangan
                </td>
                <td className="border border-black px-2.5 py-1 text-center">
                  {alfa} hari
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        {/* Bagian D: Catatan Wali Kelas */}
        <div className="rapor-avoid-break mb-3.5">
          <h3 className="mb-1.5 text-[11.5px] font-bold">
            D. Catatan Wali Kelas
          </h3>
          <div className="min-h-[54px] border border-black px-3 py-2 text-[11px] leading-relaxed whitespace-pre-line">
            {catatanWali || "-"}
          </div>
        </div>

        {/* Bagian E: Keputusan Kenaikan Kelas / Kelulusan (Semester Genap) */}
        {showKeputusan && (
          <div className="rapor-avoid-break mb-4">
            <h3 className="mb-1.5 text-[11.5px] font-bold">E. Keputusan</h3>
            <div className="border border-black px-3 py-2 text-[11px]">
              <p className="mb-1">
                Berdasarkan pencapaian seluruh kompetensi pada semester ganjil
                dan genap, peserta didik ditetapkan:
              </p>
              <p className="text-[12px] font-bold">
                {keputusanNaik || "Belum ditetapkan"}
              </p>
            </div>
          </div>
        )}

        {/* Blok Tanda Tangan */}
        <div className="rapor-avoid-break mt-6 text-[11px]">
          <div className="flex items-start justify-between gap-6 px-2">
            <div className="w-[44%]">
              <p>Mengetahui,</p>
              <p className="mb-14">Orang Tua / Wali,</p>
              <p className="font-semibold">
                ...................................
              </p>
            </div>

            <div className="w-[44%]">
              <p>
                {tempatPenetapan}, {tanggalRapor}
              </p>
              <p className="mb-14">Wali Kelas {cls.namaKelas},</p>
              <p className="font-bold underline underline-offset-2">
                {waliKelas?.nama || "..................................."}
              </p>
              <p>NIP. {waliKelas?.nip || "-"}</p>
            </div>
          </div>

          <div className="mt-5 flex justify-center">
            <div className="w-64 text-left">
              <p className="text-center">Mengetahui,</p>
              <p className="mb-14 text-center">Kepala Sekolah,</p>
              <p className="text-center font-bold underline underline-offset-2">
                {settings.kepalaSekolah ||
                  "..................................."}
              </p>
              <p className="text-center">NIP. {settings.nipKepsek || "-"}</p>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
