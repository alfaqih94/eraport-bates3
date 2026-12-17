"use client";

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
  const wajibSubjects = subjects.filter((s) => s.kelompok === "Wajib");
  const mulokSubjects = subjects.filter((s) => s.kelompok === "Muatan Lokal");

  const alamatSekolah = formatAlamatSekolah(settings);
  const tempatPenetapan =
    (settings.tempatRapor || settings.kabupatenKota || "").trim() ||
    "....................";
  const tanggalRapor = formatTanggalIndonesia(settings.tanggalRapor);
  const semesterLabel =
    settings.semester === "Ganjil" ? "1 (Ganjil)" : "2 (Genap)";

  const ekskulList = report?.ekstrakurikuler || [];
  const sakit = report?.sakit ?? 0;
  const izin = report?.izin ?? 0;
  const alfa = report?.alfa ?? 0;
  const catatanWali = (report?.catatanWali || "").trim();
  const keputusanNaik = (report?.keputusanNaik || "").trim();
  const showKeputusan = settings.semester === "Genap" || Boolean(keputusanNaik);

  const sheetWidthClass =
    paperSize === "F4" ? "max-w-[215mm]" : "max-w-[210mm]";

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
    <div className="text-black font-sans">
      {/* Lembar Opsional: Keterangan Tentang Diri Peserta Didik */}
      {showIdentitas && (
        <section
          className={`rapor-sheet rapor-page-break bg-white mx-auto w-full ${sheetWidthClass} border border-slate-300 shadow-md p-[12mm] sm:p-[14mm] mb-6 print:mb-0 text-[12px] leading-relaxed`}
        >
          {showKop && (
            <div className="text-center border-b-[3px] border-double border-black pb-2.5 mb-5">
              <p className="text-[11px] uppercase tracking-wider font-semibold">
                Pemerintah {settings.kabupatenKota || "Kabupaten/Kota"}
              </p>
              <h2 className="text-[16px] font-bold uppercase tracking-wide">
                {settings.namaSekolah || "SEKOLAH DASAR"}
              </h2>
              <p className="text-[10.5px]">{alamatSekolah}</p>
              {settings.npsn && (
                <p className="text-[10.5px]">NPSN: {settings.npsn}</p>
              )}
            </div>
          )}

          <h2 className="text-center font-bold uppercase text-[14px] tracking-wide mb-6 underline underline-offset-4">
            Keterangan Tentang Diri Peserta Didik
          </h2>

          <table className="w-full text-[12px] border-collapse">
            <tbody>
              {[
                ["1.", "Nama Lengkap Peserta Didik", student.namaLengkap],
                [
                  "2.",
                  "NIS / NISN",
                  `${student.nis || "-"} / ${student.nisn || "-"}`,
                ],
                [
                  "3.",
                  "Tempat, Tanggal Lahir",
                  formatTTLSiswa(student.tempatLahir, student.tanggalLahir),
                ],
                [
                  "4.",
                  "Jenis Kelamin",
                  student.jenisKelamin === "L" ? "Laki-laki" : "Perempuan",
                ],
                ["5.", "Agama", student.agama || "-"],
                ["6.", "Alamat Peserta Didik", student.alamat || "-"],
                ["7.", "Nama Ayah", student.namaAyah || "-"],
                ["8.", "Nama Ibu", student.namaIbu || "-"],
                ["9.", "Kelas", cls.namaKelas],
                ["10.", "Nama Sekolah", settings.namaSekolah || "-"],
                ["11.", "NPSN", settings.npsn || "-"],
                ["12.", "Alamat Sekolah", alamatSekolah],
              ].map(([no, label, value]) => (
                <tr key={no} className="align-top">
                  <td className="w-7 py-1.5">{no}</td>
                  <td className="w-56 py-1.5">{label}</td>
                  <td className="w-4 py-1.5 text-center">:</td>
                  <td className="py-1.5 font-medium">{value}</td>
                </tr>
              ))}
            </tbody>
          </table>

          <div className="mt-14 flex items-end justify-between px-4 rapor-avoid-break">
            <div className="w-[30mm] h-[40mm] border border-black flex flex-col items-center justify-center text-[10px] text-slate-600">
              <span>Pas Foto</span>
              <span>3 x 4</span>
            </div>

            <div className="w-64 text-[12px]">
              <p>
                {tempatPenetapan}, {tanggalRapor}
              </p>
              <p className="mb-16">Kepala Sekolah,</p>
              <p className="font-bold underline underline-offset-2">
                {settings.kepalaSekolah || ".............................."}
              </p>
              <p>NIP. {settings.nipKepsek || "-"}</p>
            </div>
          </div>
        </section>
      )}

      {/* Lembar Utama: Laporan Hasil Belajar */}
      <section
        className={`rapor-sheet ${
          !isLastStudent ? "rapor-page-break" : ""
        } bg-white mx-auto w-full ${sheetWidthClass} border border-slate-300 shadow-md p-[10mm] sm:p-[13mm] mb-6 print:mb-0 text-[11.5px] leading-snug`}
      >
        {/* Kop Surat Opsional */}
        {showKop && (
          <div className="text-center border-b-[3px] border-double border-black pb-2 mb-3.5">
            <h2 className="text-[15px] font-bold uppercase tracking-wide">
              {settings.namaSekolah || "SEKOLAH DASAR"}
            </h2>
            <p className="text-[10px]">
              {alamatSekolah}
              {settings.npsn ? ` | NPSN: ${settings.npsn}` : ""}
            </p>
          </div>
        )}

        {/* Judul Rapor */}
        <h2 className="text-center font-bold uppercase text-[14px] tracking-wide mb-3.5">
          Laporan Hasil Belajar
        </h2>

        {/* Identitas Peserta Didik */}
        <div className="grid grid-cols-12 gap-x-4 text-[11px] mb-3.5 pb-2.5 border-b border-black">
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
          <h3 className="font-bold text-[11.5px] mb-1.5">A. Nilai Akademik</h3>
          <table className="rapor-table w-full border-collapse border border-black text-[11px]">
            <thead>
              <tr className="bg-slate-100">
                <th className="border border-black px-2 py-1.5 text-center w-9">
                  No
                </th>
                <th className="border border-black px-2.5 py-1.5 text-left w-[30%]">
                  Mata Pelajaran
                </th>
                <th className="border border-black px-2 py-1.5 text-center w-16">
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
                    className="border border-black px-3 py-2 text-center italic text-slate-500"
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
                          className="border border-black px-2.5 py-1 font-bold text-[10.5px]"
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
        <div className="mb-3.5 rapor-avoid-break">
          <h3 className="font-bold text-[11.5px] mb-1.5">B. Ekstrakurikuler</h3>
          <table className="rapor-table w-full border-collapse border border-black text-[11px]">
            <thead>
              <tr className="bg-slate-100">
                <th className="border border-black px-2 py-1 text-center w-9">
                  No
                </th>
                <th className="border border-black px-2.5 py-1 text-left w-[30%]">
                  Kegiatan Ekstrakurikuler
                </th>
                <th className="border border-black px-2 py-1 text-center w-24">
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
        <div className="mb-3.5 rapor-avoid-break">
          <h3 className="font-bold text-[11.5px] mb-1.5">C. Ketidakhadiran</h3>
          <table className="w-[52%] min-w-[240px] border-collapse border border-black text-[11px]">
            <tbody>
              <tr>
                <td className="border border-black px-2.5 py-1 w-[62%]">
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
        <div className="mb-3.5 rapor-avoid-break">
          <h3 className="font-bold text-[11.5px] mb-1.5">
            D. Catatan Wali Kelas
          </h3>
          <div className="border border-black px-3 py-2 min-h-[54px] text-[11px] leading-relaxed whitespace-pre-line">
            {catatanWali || "-"}
          </div>
        </div>

        {/* Bagian E: Keputusan Kenaikan Kelas / Kelulusan (Semester Genap) */}
        {showKeputusan && (
          <div className="mb-4 rapor-avoid-break">
            <h3 className="font-bold text-[11.5px] mb-1.5">E. Keputusan</h3>
            <div className="border border-black px-3 py-2 text-[11px]">
              <p className="mb-1">
                Berdasarkan pencapaian seluruh kompetensi pada semester ganjil
                dan genap, peserta didik ditetapkan:
              </p>
              <p className="font-bold text-[12px]">
                {keputusanNaik || "Belum ditetapkan"}
              </p>
            </div>
          </div>
        )}

        {/* Blok Tanda Tangan */}
        <div className="mt-6 rapor-avoid-break text-[11px]">
          <div className="flex justify-between items-start gap-6 px-2">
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
              <p className="text-center mb-14">Kepala Sekolah,</p>
              <p className="font-bold underline underline-offset-2 text-center">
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
