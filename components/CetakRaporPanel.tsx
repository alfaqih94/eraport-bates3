"use client";

import { useEffect, useState, useMemo, useCallback } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import {
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  where,
} from "firebase/firestore";
import { db } from "@/lib/firebase";
import { useAuth } from "@/context/AuthContext";
import RaporDocument from "@/components/RaporDocument";
import {
  formatClassLabel,
  getWaliKelasClasses,
  sortClasses,
  sortSubjects,
} from "@/lib/teaching";
import {
  ClassData,
  ClassReportData,
  GradeData,
  SchoolSettings,
  StudentData,
  SubjectData,
} from "@/types";
import {
  Printer,
  Loader2,
  AlertCircle,
  ArrowLeft,
  Info,
  ShieldAlert,
  FileText,
} from "lucide-react";

interface CetakRaporPanelProps {
  mode: "admin" | "guru";
}

type PrintMode = "single" | "class" | "all_classes";
type PaperSize = "A4" | "F4";

function isIdentityComplete(s: StudentData): boolean {
  return Boolean(
    s.namaAyah?.trim() &&
    s.namaIbu?.trim() &&
    s.pekerjaanAyah?.trim() &&
    s.pekerjaanIbu?.trim() &&
    (s.alamatOrtuJalan?.trim() || s.alamat?.trim()) &&
    s.alamatOrtuDesa?.trim() &&
    s.alamatOrtuKecamatan?.trim() &&
    s.alamatOrtuKabupaten?.trim() &&
    s.alamatOrtuProvinsi?.trim(),
  );
}

export default function CetakRaporPanel({ mode }: CetakRaporPanelProps) {
  const { profile } = useAuth();
  const searchParams = useSearchParams();

  const initialClassParam = searchParams.get("classId") || "";
  const initialStudentParam = searchParams.get("studentId") || "";
  const initialModeParam = searchParams.get("mode");

  const [settings, setSettings] = useState<SchoolSettings | null>(null);
  const [allClasses, setAllClasses] = useState<ClassData[]>([]);
  const [subjects, setSubjects] = useState<SubjectData[]>([]);
  const [initLoading, setInitLoading] = useState(true);

  const [selectedClassId, setSelectedClassId] = useState("");
  const [printMode, setPrintMode] = useState<PrintMode>(
    initialModeParam === "all" ? "class" : "single",
  );
  const [selectedStudentId, setSelectedStudentId] = useState("");
  const [paperSize, setPaperSize] = useState<PaperSize>("A4");
  const [showKop, setShowKop] = useState(true);
  const [showIdentitas, setShowIdentitas] = useState(false);

  const [students, setStudents] = useState<StudentData[]>([]);
  const [gradesByStudentSubject, setGradesByStudentSubject] = useState<
    Record<string, Record<string, GradeData>>
  >({});
  const [reportsByStudent, setReportsByStudent] = useState<
    Record<string, ClassReportData>
  >({});
  const [waliByUserId, setWaliByUserId] = useState<
    Record<string, { nama: string; nip?: string }>
  >({});

  const [loadingData, setLoadingData] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Mode efektif: guru tidak pernah bisa masuk ke "all_classes"
  const effectivePrintMode: PrintMode =
    mode === "guru" && printMode === "all_classes" ? "class" : printMode;

  useEffect(() => {
    async function init() {
      try {
        const [settingsSnap, classesSnap, subjectsSnap] = await Promise.all([
          getDoc(doc(db, "settings", "sekolah")),
          getDocs(collection(db, "classes")),
          getDocs(collection(db, "subjects")),
        ]);

        if (settingsSnap.exists()) {
          setSettings(settingsSnap.data() as SchoolSettings);
        }

        const classList: ClassData[] = sortClasses(
          classesSnap.docs.map((d) => ({
            ...(d.data() as Omit<ClassData, "id">),
            id: d.id,
          })),
        );
        setAllClasses(classList);

        const subjectList: SubjectData[] = sortSubjects(
          subjectsSnap.docs.map((d) => ({
            ...(d.data() as Omit<SubjectData, "id">),
            id: d.id,
          })),
        );
        setSubjects(subjectList);
      } catch (err) {
        console.error(err);
        setErrorMsg("Gagal memuat data awal cetak rapor.");
      } finally {
        setInitLoading(false);
      }
    }

    init();
  }, []);

  // Admin melihat semua kelas; Guru hanya melihat kelas perwaliannya
  const visibleClasses = useMemo(() => {
    if (mode === "admin") return allClasses;
    return getWaliKelasClasses(profile?.uid, allClasses);
  }, [mode, allClasses, profile?.uid]);

  const classMap = useMemo(
    () => new Map(allClasses.map((c) => [c.id, c])),
    [allClasses],
  );

  // Pastikan selectedClassId selalu valid di dalam visibleClasses
  useEffect(() => {
    if (initLoading) return;
    if (visibleClasses.length === 0) {
      setSelectedClassId("");
      return;
    }

    const stillValid = visibleClasses.some((c) => c.id === selectedClassId);
    if (!stillValid) {
      const fromParam = initialClassParam
        ? visibleClasses.find((c) => c.id === initialClassParam)
        : null;
      setSelectedClassId((fromParam || visibleClasses[0]).id);
    }
  }, [initLoading, visibleClasses, selectedClassId, initialClassParam]);

  const selectedClass = useMemo(
    () => visibleClasses.find((c) => c.id === selectedClassId) || null,
    [visibleClasses, selectedClassId],
  );

  // Cover, Identitas 1 & Identitas 2 hanya aktif bila pilihan memuat Kelas 1
  const hasKelasSatuInSelection = useMemo(() => {
    if (effectivePrintMode === "all_classes") {
      return visibleClasses.some((c) => c.tingkat === 1);
    }
    return selectedClass?.tingkat === 1;
  }, [effectivePrintMode, visibleClasses, selectedClass]);

  const effectiveShowIdentitas = hasKelasSatuInSelection && showIdentitas;

  const loadPreviewData = useCallback(async () => {
    if (
      !settings?.tahunAjaran ||
      !settings?.semester ||
      visibleClasses.length === 0
    ) {
      setStudents([]);
      setGradesByStudentSubject({});
      setReportsByStudent({});
      setWaliByUserId({});
      return;
    }

    const isMassAll = mode === "admin" && effectivePrintMode === "all_classes";
    if (!isMassAll && !selectedClass) {
      setStudents([]);
      setGradesByStudentSubject({});
      setReportsByStudent({});
      setWaliByUserId({});
      return;
    }

    setLoadingData(true);
    setErrorMsg(null);

    try {
      const [studentsSnap, gradesSnap, reportsSnap] = await Promise.all([
        isMassAll
          ? getDocs(collection(db, "students"))
          : getDocs(
              query(
                collection(db, "students"),
                where("classId", "==", selectedClass!.id),
              ),
            ),
        getDocs(
          query(
            collection(db, "grades"),
            where("tahunAjaran", "==", settings.tahunAjaran),
            where("semester", "==", settings.semester),
          ),
        ),
        getDocs(
          query(
            collection(db, "class_reports"),
            where("tahunAjaran", "==", settings.tahunAjaran),
            where("semester", "==", settings.semester),
          ),
        ),
      ]);

      const classOrderMap = new Map(
        visibleClasses.map((c, idx) => [c.id, idx]),
      );

      const studentList: StudentData[] = studentsSnap.docs
        .map((d) => ({
          ...(d.data() as Omit<StudentData, "id">),
          id: d.id,
        }))
        .filter((s) => classOrderMap.has(s.classId))
        .sort((a, b) => {
          const cDiff =
            (classOrderMap.get(a.classId) ?? 999) -
            (classOrderMap.get(b.classId) ?? 999);
          if (cDiff !== 0) return cDiff;
          return a.namaLengkap.localeCompare(b.namaLengkap, "id");
        });

      const idSet = new Set(studentList.map((s) => s.id));

      const gMap: Record<string, Record<string, GradeData>> = {};
      gradesSnap.docs.forEach((d) => {
        const g = d.data() as GradeData;
        if (!idSet.has(g.studentId)) return;
        if (!gMap[g.studentId]) gMap[g.studentId] = {};
        gMap[g.studentId][g.subjectId] = { ...g, id: d.id };
      });

      const rMap: Record<string, ClassReportData> = {};
      reportsSnap.docs.forEach((d) => {
        const r = d.data() as ClassReportData;
        if (!idSet.has(r.studentId)) return;
        rMap[r.studentId] = { ...r, id: d.id };
      });

      // Ambil nama & NIP Wali Kelas yang relevan
      const targetClasses = isMassAll ? visibleClasses : [selectedClass!];
      const uniqueWaliIds = Array.from(
        new Set(
          targetClasses
            .map((c) => c.waliKelasId)
            .filter((wid): wid is string => Boolean(wid)),
        ),
      );

      const waliEntries = await Promise.all(
        uniqueWaliIds.map(async (wid) => {
          if (wid === profile?.uid) {
            return [wid, { nama: profile.nama, nip: profile.nip }] as const;
          }
          try {
            const wSnap = await getDoc(doc(db, "users", wid));
            if (wSnap.exists()) {
              const wd = wSnap.data();
              return [
                wid,
                {
                  nama: String(wd.nama || ""),
                  nip: wd.nip ? String(wd.nip) : undefined,
                },
              ] as const;
            }
          } catch {
            // abaikan jika dokumen user tidak terbaca
          }
          return null;
        }),
      );

      const wMap: Record<string, { nama: string; nip?: string }> = {};
      for (const entry of waliEntries) {
        if (entry) wMap[entry[0]] = entry[1];
      }

      setStudents(studentList);
      setGradesByStudentSubject(gMap);
      setReportsByStudent(rMap);
      setWaliByUserId(wMap);

      setSelectedStudentId((prev) => {
        if (prev && studentList.some((s) => s.id === prev)) return prev;
        if (
          initialStudentParam &&
          studentList.some((s) => s.id === initialStudentParam)
        ) {
          return initialStudentParam;
        }
        return studentList[0]?.id || "";
      });
    } catch (err) {
      console.error(err);
      setErrorMsg(
        "Gagal memuat data rapor dari Firestore. Pastikan Firestore Rules sudah di-Publish.",
      );
    } finally {
      setLoadingData(false);
    }
  }, [
    settings,
    visibleClasses,
    mode,
    effectivePrintMode,
    selectedClass,
    profile,
    initialStudentParam,
  ]);

  useEffect(() => {
    if (!initLoading) {
      loadPreviewData();
    }
  }, [initLoading, loadPreviewData]);

  const studentsToPrint = useMemo(() => {
    if (effectivePrintMode === "single") {
      const found = students.find((s) => s.id === selectedStudentId);
      return found ? [found] : [];
    }
    return students;
  }, [effectivePrintMode, students, selectedStudentId]);

  const incompleteCount = useMemo(() => {
    return studentsToPrint.filter((s) => {
      const cls = classMap.get(s.classId);
      if (!cls) return false;
      const classSubjs = subjects.filter((m) =>
        (m.tingkatList || []).includes(cls.tingkat),
      );
      if (classSubjs.length === 0) return false;

      const gMap = gradesByStudentSubject[s.id] || {};
      const filled = classSubjs.filter(
        (sub) =>
          typeof gMap[sub.id]?.nilaiAkhir === "number" &&
          Number.isFinite(gMap[sub.id]?.nilaiAkhir),
      ).length;
      return filled < classSubjs.length;
    }).length;
  }, [studentsToPrint, classMap, subjects, gradesByStudentSubject]);

  const incompleteIdentityCount = useMemo(() => {
    if (!effectiveShowIdentitas) return 0;
    return studentsToPrint.filter((s) => {
      const cls = classMap.get(s.classId);
      if (!cls || cls.tingkat !== 1) return false;
      return !isIdentityComplete(s);
    }).length;
  }, [effectiveShowIdentitas, studentsToPrint, classMap]);

  const pageCss =
    paperSize === "F4"
      ? "@page { size: 215mm 330mm; margin: 12mm 14mm; }"
      : "@page { size: 210mm 297mm; margin: 12mm 14mm; }";

  // Kunci tampilan bila guru bukan Wali Kelas
  if (!initLoading && mode === "guru" && visibleClasses.length === 0) {
    return (
      <div className="mx-auto mt-10 max-w-lg rounded-2xl border border-amber-200 bg-amber-50 p-6 text-center text-slate-900">
        <ShieldAlert className="mx-auto mb-3 h-10 w-10 text-amber-600" />
        <h2 className="text-lg font-bold">Cetak Rapor Khusus Wali Kelas</h2>
        <p className="mt-2 text-sm text-slate-700">
          Akun Anda belum ditetapkan sebagai Wali Kelas pada kelas mana pun.
          Pencetakan rapor hanya dapat dilakukan oleh Wali Kelas yang
          bersangkutan atau Administrator / Operator sekolah.
        </p>
      </div>
    );
  }

  return (
    <>
      {/* Aturan ukuran kertas dinamis untuk @media print */}
      <style>{pageCss}</style>

      {/* Toolbar Kontrol (disembunyikan saat mencetak) */}
      <div className="mb-6 space-y-4 print:hidden">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Link
            href={mode === "admin" ? "/admin" : "/guru/wali-kelas"}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-blue-700"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>
              {mode === "admin"
                ? "Kembali ke Dashboard Admin"
                : "Kembali ke Data Wali Kelas"}
            </span>
          </Link>

          {settings?.tahunAjaran && (
            <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-700">
              TA {settings.tahunAjaran} • Semester {settings.semester}
            </span>
          )}
        </div>

        {errorMsg && (
          <div className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 p-3.5 text-sm text-red-700">
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {initLoading ? (
          <div className="flex items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white p-10 text-sm text-slate-500">
            <Loader2 className="h-5 w-5 animate-spin text-blue-600" />
            <span>Menyiapkan halaman cetak rapor...</span>
          </div>
        ) : !settings?.tahunAjaran || allClasses.length === 0 ? (
          <div className="rounded-2xl border border-amber-200 bg-amber-50 p-6 text-sm text-amber-800">
            Lengkapi <strong>Profil Sekolah & TA</strong> dan{" "}
            <strong>Data Kelas</strong> di Panel Admin terlebih dahulu sebelum
            mencetak rapor.
          </div>
        ) : (
          <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5">
            <div className="grid grid-cols-1 items-end gap-4 md:grid-cols-12">
              {/* Mode Cetak */}
              <div className="md:col-span-3">
                <label className="mb-1.5 block text-xs font-semibold tracking-wide text-slate-600 uppercase">
                  Mode Cetak
                </label>
                <select
                  value={effectivePrintMode}
                  onChange={(e) => setPrintMode(e.target.value as PrintMode)}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900"
                >
                  <option value="single">1 Siswa</option>
                  <option value="class">1 Kelas Penuh</option>
                  {mode === "admin" && (
                    <option value="all_classes">
                      Semua Kelas (Cetak Massal)
                    </option>
                  )}
                </select>
              </div>

              {/* Pilih Kelas */}
              <div className="md:col-span-2">
                <label className="mb-1.5 block text-xs font-semibold tracking-wide text-slate-600 uppercase">
                  Pilih Kelas
                </label>
                <select
                  value={selectedClassId}
                  disabled={effectivePrintMode === "all_classes"}
                  onChange={(e) => setSelectedClassId(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 disabled:bg-slate-100 disabled:text-slate-500"
                >
                  {effectivePrintMode === "all_classes" ? (
                    <option value="">
                      Semua ({visibleClasses.length} kls)
                    </option>
                  ) : (
                    visibleClasses.map((c) => (
                      <option key={c.id} value={c.id}>
                        {formatClassLabel(c.namaKelas)} (Fase {c.fase})
                      </option>
                    ))
                  )}
                </select>
              </div>

              {/* Pilih Siswa */}
              <div className="md:col-span-3">
                <label className="mb-1.5 block text-xs font-semibold tracking-wide text-slate-600 uppercase">
                  Pilih Siswa
                </label>
                <select
                  value={selectedStudentId}
                  disabled={
                    effectivePrintMode !== "single" || students.length === 0
                  }
                  onChange={(e) => setSelectedStudentId(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 disabled:bg-slate-100 disabled:text-slate-500"
                >
                  {effectivePrintMode !== "single" ? (
                    <option value="">Semua ({students.length} siswa)</option>
                  ) : students.length === 0 ? (
                    <option value="">Tidak ada siswa</option>
                  ) : (
                    students.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.namaLengkap}
                      </option>
                    ))
                  )}
                </select>
              </div>

              {/* Ukuran Kertas */}
              <div className="md:col-span-2">
                <label className="mb-1.5 block text-xs font-semibold tracking-wide text-slate-600 uppercase">
                  Ukuran Kertas
                </label>
                <select
                  value={paperSize}
                  onChange={(e) => setPaperSize(e.target.value as PaperSize)}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900"
                >
                  <option value="A4">A4 (210 x 297 mm)</option>
                  <option value="F4">F4 (215 x 330 mm)</option>
                </select>
              </div>

              {/* Tombol Cetak */}
              <div className="md:col-span-2">
                <button
                  type="button"
                  onClick={() => window.print()}
                  disabled={loadingData || studentsToPrint.length === 0}
                  className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-emerald-700 disabled:bg-slate-300"
                >
                  <Printer className="h-4 w-4" />
                  <span>Cetak ({studentsToPrint.length})</span>
                </button>
              </div>
            </div>

            <div className="flex flex-col justify-between gap-3 border-t border-slate-100 pt-3 text-xs text-slate-700 sm:flex-row sm:items-center">
              <div className="flex flex-wrap items-center gap-5">
                <label className="inline-flex cursor-pointer items-center gap-2 select-none">
                  <input
                    type="checkbox"
                    checked={showKop}
                    onChange={(e) => setShowKop(e.target.checked)}
                    className="h-4 w-4 rounded accent-blue-700"
                  />
                  <span>Tampilkan Kop Sekolah</span>
                </label>
                <label
                  className={`inline-flex items-center gap-2 select-none ${
                    hasKelasSatuInSelection
                      ? "cursor-pointer text-slate-700"
                      : "cursor-not-allowed text-slate-400"
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={effectiveShowIdentitas}
                    disabled={!hasKelasSatuInSelection}
                    onChange={(e) => setShowIdentitas(e.target.checked)}
                    className="h-4 w-4 rounded accent-blue-700 disabled:cursor-not-allowed"
                  />
                  <span>
                    {!hasKelasSatuInSelection
                      ? "Sertakan Cover & Identitas 1–2 (hanya untuk Kelas 1)"
                      : effectivePrintMode === "all_classes"
                        ? "Sertakan Cover & Identitas 1–2 (khusus siswa Kelas 1)"
                        : "Sertakan Cover, Identitas 1 & 2 (Foto 3 × 4)"}
                  </span>
                </label>
              </div>

              <p className="flex items-center gap-1.5 text-[11px] text-slate-500">
                <Info className="h-3.5 w-3.5 shrink-0 text-blue-600" />
                <span>
                  Di dialog cetak browser, matikan{" "}
                  <strong>Headers and footers</strong> dan pilih tujuan{" "}
                  <strong>Save as PDF</strong> jika ingin menyimpan file.
                </span>
              </p>
            </div>

            {mode === "admin" &&
              effectivePrintMode === "all_classes" &&
              studentsToPrint.length > 100 && (
                <div className="flex items-center gap-2 rounded-xl border border-blue-200 bg-blue-50 px-3.5 py-2.5 text-xs text-blue-800">
                  <Info className="h-4 w-4 shrink-0 text-blue-600" />
                  <span>
                    Total <strong>{studentsToPrint.length} siswa</strong> akan
                    disiapkan sekaligus. Jika browser terasa lambat saat
                    menyimpan PDF, disarankan mencetak bertahap dengan mode{" "}
                    <strong>1 Kelas Penuh</strong>.
                  </span>
                </div>
              )}

            {!loadingData && incompleteCount > 0 && (
              <div className="flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-800">
                <AlertCircle className="h-4 w-4 shrink-0 text-amber-600" />
                <span>
                  Catatan: <strong>{incompleteCount} siswa</strong> belum
                  memiliki nilai lengkap di semua mata pelajaran. Rapor tetap
                  bisa dipratinjau atau dicetak.
                </span>
              </div>
            )}

            {!loadingData && incompleteIdentityCount > 0 && (
              <div className="flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-800">
                <AlertCircle className="h-4 w-4 shrink-0 text-amber-600" />
                <span>
                  Catatan Identitas:{" "}
                  <strong>{incompleteIdentityCount} siswa Kelas 1</strong> belum
                  memiliki data pekerjaan/alamat orang tua yang lengkap.{" "}
                  {mode === "admin" ? (
                    <Link
                      href="/admin/siswa"
                      className="font-semibold underline underline-offset-2 hover:text-amber-950"
                    >
                      Lengkapi di Data Siswa
                    </Link>
                  ) : (
                    "Minta Administrator melengkapinya di menu Data Siswa."
                  )}
                </span>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Area Pratinjau & Cetak Dokumen */}
      {!initLoading &&
        settings &&
        (effectivePrintMode === "all_classes"
          ? visibleClasses.length > 0
          : Boolean(selectedClass)) && (
          <div className="print:p-0">
            {loadingData ? (
              <div className="flex items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white p-16 text-sm text-slate-500 print:hidden">
                <Loader2 className="h-5 w-5 animate-spin text-blue-600" />
                <span>Menyusun pratinjau rapor...</span>
              </div>
            ) : studentsToPrint.length === 0 ? (
              <div className="flex flex-col items-center gap-2 rounded-2xl border border-slate-200 bg-white p-12 text-center text-sm text-slate-500 print:hidden">
                <FileText className="h-9 w-9 text-slate-300" />
                <p>
                  Belum ada siswa untuk dicetak pada pilihan{" "}
                  <strong>
                    {effectivePrintMode === "all_classes"
                      ? "Semua Kelas"
                      : selectedClass
                        ? formatClassLabel(selectedClass.namaKelas)
                        : "-"}
                  </strong>
                  .
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto pb-8 print:overflow-visible print:pb-0">
                {studentsToPrint.map((student, idx) => {
                  const studentClass = classMap.get(student.classId);
                  if (!studentClass) return null;

                  const studentSubjects = subjects.filter((m) =>
                    (m.tingkatList || []).includes(studentClass.tingkat),
                  );
                  const waliKelasInfo = studentClass.waliKelasId
                    ? waliByUserId[studentClass.waliKelasId] || null
                    : null;

                  return (
                    <RaporDocument
                      key={student.id}
                      settings={settings}
                      cls={studentClass}
                      student={student}
                      subjects={studentSubjects}
                      gradesBySubject={gradesByStudentSubject[student.id] || {}}
                      report={reportsByStudent[student.id] || null}
                      waliKelas={waliKelasInfo}
                      showKop={showKop}
                      showIdentitas={effectiveShowIdentitas}
                      paperSize={paperSize}
                      isLastStudent={idx === studentsToPrint.length - 1}
                    />
                  );
                })}
              </div>
            )}
          </div>
        )}
    </>
  );
}
