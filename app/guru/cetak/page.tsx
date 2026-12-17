"use client";

import { Suspense, useEffect, useState, useMemo, useCallback } from "react";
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
import ProtectedRoute from "@/components/ProtectedRoute";
import DashboardLayout from "@/components/DashboardLayout";
import RaporDocument from "@/components/RaporDocument";
import {
  ClassData,
  ClassReportData,
  GradeData,
  SchoolSettings,
  StudentData,
  SubjectData,
} from "@/types";
import { Printer, Loader2, AlertCircle, ArrowLeft, Info } from "lucide-react";

type PrintMode = "single" | "all";
type PaperSize = "A4" | "F4";

function CetakRaporContent() {
  const { profile } = useAuth();
  const searchParams = useSearchParams();

  const initialClassParam = searchParams.get("classId") || "";
  const initialStudentParam = searchParams.get("studentId") || "";
  const initialModeParam = searchParams.get("mode");

  const [settings, setSettings] = useState<SchoolSettings | null>(null);
  const [classes, setClasses] = useState<ClassData[]>([]);
  const [subjects, setSubjects] = useState<SubjectData[]>([]);
  const [initLoading, setInitLoading] = useState(true);

  const [selectedClassId, setSelectedClassId] = useState("");
  const [printMode, setPrintMode] = useState<PrintMode>(
    initialModeParam === "all" ? "all" : "single",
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
  const [waliKelasInfo, setWaliKelasInfo] = useState<{
    nama: string;
    nip?: string;
  } | null>(null);

  const [loadingData, setLoadingData] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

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

        const classList: ClassData[] = classesSnap.docs.map((d) => ({
          ...(d.data() as Omit<ClassData, "id">),
          id: d.id,
        }));
        classList.sort((a, b) =>
          a.tingkat !== b.tingkat
            ? a.tingkat - b.tingkat
            : a.namaKelas.localeCompare(b.namaKelas),
        );
        setClasses(classList);

        const subjectList: SubjectData[] = subjectsSnap.docs.map((d) => ({
          ...(d.data() as Omit<SubjectData, "id">),
          id: d.id,
        }));
        subjectList.sort((a, b) => a.urutan - b.urutan);
        setSubjects(subjectList);

        if (classList.length > 0) {
          const fromParam = initialClassParam
            ? classList.find((c) => c.id === initialClassParam)
            : null;
          const ownClass = profile?.waliKelasId
            ? classList.find((c) => c.id === profile.waliKelasId)
            : null;
          setSelectedClassId((fromParam || ownClass || classList[0]).id);
        }
      } catch (err) {
        console.error(err);
        setErrorMsg("Gagal memuat data awal cetak rapor.");
      } finally {
        setInitLoading(false);
      }
    }

    init();
  }, [initialClassParam, profile?.waliKelasId]);

  const selectedClass = useMemo(
    () => classes.find((c) => c.id === selectedClassId) || null,
    [classes, selectedClassId],
  );

  const classSubjects = useMemo(() => {
    if (!selectedClass) return [];
    return subjects.filter((m) =>
      (m.tingkatList || []).includes(selectedClass.tingkat),
    );
  }, [subjects, selectedClass]);

  const loadPreviewData = useCallback(async () => {
    if (!selectedClass || !settings?.tahunAjaran || !settings?.semester) {
      setStudents([]);
      setGradesByStudentSubject({});
      setReportsByStudent({});
      setWaliKelasInfo(null);
      return;
    }

    setLoadingData(true);
    setErrorMsg(null);

    try {
      const [studentsSnap, gradesSnap, reportsSnap] = await Promise.all([
        getDocs(
          query(
            collection(db, "students"),
            where("classId", "==", selectedClass.id),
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

      const studentList: StudentData[] = studentsSnap.docs.map((d) => ({
        ...(d.data() as Omit<StudentData, "id">),
        id: d.id,
      }));
      studentList.sort((a, b) => a.namaLengkap.localeCompare(b.namaLengkap));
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

      // Ambil nama & NIP wali kelas
      let waliInfo: { nama: string; nip?: string } | null = null;
      if (selectedClass.waliKelasId) {
        if (selectedClass.waliKelasId === profile?.uid) {
          waliInfo = { nama: profile.nama, nip: profile.nip };
        } else {
          try {
            const wSnap = await getDoc(
              doc(db, "users", selectedClass.waliKelasId),
            );
            if (wSnap.exists()) {
              const wd = wSnap.data();
              waliInfo = {
                nama: String(wd.nama || ""),
                nip: wd.nip ? String(wd.nip) : undefined,
              };
            }
          } catch {
            waliInfo = null;
          }
        }
      }

      setStudents(studentList);
      setGradesByStudentSubject(gMap);
      setReportsByStudent(rMap);
      setWaliKelasInfo(waliInfo);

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
      setErrorMsg("Gagal memuat data rapor dari Firestore.");
    } finally {
      setLoadingData(false);
    }
  }, [selectedClass, settings, profile, initialStudentParam]);

  useEffect(() => {
    if (!initLoading) {
      loadPreviewData();
    }
  }, [initLoading, loadPreviewData]);

  const studentsToPrint = useMemo(() => {
    if (printMode === "all") return students;
    const found = students.find((s) => s.id === selectedStudentId);
    return found ? [found] : [];
  }, [printMode, students, selectedStudentId]);

  const incompleteCount = useMemo(() => {
    if (classSubjects.length === 0) return 0;
    return studentsToPrint.filter((s) => {
      const gMap = gradesByStudentSubject[s.id] || {};
      const filled = classSubjects.filter(
        (sub) =>
          typeof gMap[sub.id]?.nilaiAkhir === "number" &&
          Number.isFinite(gMap[sub.id]?.nilaiAkhir),
      ).length;
      return filled < classSubjects.length;
    }).length;
  }, [studentsToPrint, gradesByStudentSubject, classSubjects]);

  const pageCss =
    paperSize === "F4"
      ? "@page { size: 215mm 330mm; margin: 12mm 14mm; }"
      : "@page { size: 210mm 297mm; margin: 12mm 14mm; }";

  return (
    <ProtectedRoute allowedRoles={["guru"]}>
      <DashboardLayout title="Cetak Rapor PDF">
        {/* Aturan ukuran kertas dinamis untuk @media print */}
        <style>{pageCss}</style>

        {/* Toolbar Kontrol (disembunyikan saat mencetak) */}
        <div className="print:hidden space-y-4 mb-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Link
              href="/guru/wali-kelas"
              className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-blue-700"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Kembali ke Data Wali Kelas</span>
            </Link>
          </div>

          {errorMsg && (
            <div className="bg-red-50 border border-red-200 text-red-700 rounded-xl p-3.5 text-sm flex items-start gap-2.5">
              <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {initLoading ? (
            <div className="bg-white rounded-2xl border border-slate-200 p-10 flex items-center justify-center gap-2 text-slate-500 text-sm">
              <Loader2 className="w-5 h-5 animate-spin text-blue-600" />
              <span>Menyiapkan halaman cetak rapor...</span>
            </div>
          ) : !settings?.tahunAjaran || classes.length === 0 ? (
            <div className="bg-amber-50 border border-amber-200 rounded-2xl p-6 text-amber-800 text-sm">
              Lengkapi <strong>Profil Sekolah & TA</strong> dan{" "}
              <strong>Data Kelas</strong> di Panel Admin terlebih dahulu sebelum
              mencetak rapor.
            </div>
          ) : (
            <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
                <div className="md:col-span-3">
                  <label className="block text-xs font-semibold text-slate-600 uppercase tracking-wide mb-1.5">
                    Pilih Kelas
                  </label>
                  <select
                    value={selectedClassId}
                    onChange={(e) => setSelectedClassId(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-300 bg-white text-sm text-slate-900"
                  >
                    {classes.map((c) => (
                      <option key={c.id} value={c.id}>
                        Kelas {c.namaKelas} (Fase {c.fase})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="md:col-span-2">
                  <label className="block text-xs font-semibold text-slate-600 uppercase tracking-wide mb-1.5">
                    Mode Cetak
                  </label>
                  <select
                    value={printMode}
                    onChange={(e) => setPrintMode(e.target.value as PrintMode)}
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-300 bg-white text-sm text-slate-900"
                  >
                    <option value="single">1 Siswa</option>
                    <option value="all">1 Kelas ({students.length})</option>
                  </select>
                </div>

                <div className="md:col-span-3">
                  <label className="block text-xs font-semibold text-slate-600 uppercase tracking-wide mb-1.5">
                    Pilih Siswa
                  </label>
                  <select
                    value={selectedStudentId}
                    disabled={printMode === "all" || students.length === 0}
                    onChange={(e) => setSelectedStudentId(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-300 bg-white text-sm text-slate-900 disabled:bg-slate-100 disabled:text-slate-500"
                  >
                    {students.length === 0 ? (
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

                <div className="md:col-span-2">
                  <label className="block text-xs font-semibold text-slate-600 uppercase tracking-wide mb-1.5">
                    Ukuran Kertas
                  </label>
                  <select
                    value={paperSize}
                    onChange={(e) => setPaperSize(e.target.value as PaperSize)}
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-300 bg-white text-sm text-slate-900"
                  >
                    <option value="A4">A4 (210 x 297 mm)</option>
                    <option value="F4">F4 (215 x 330 mm)</option>
                  </select>
                </div>

                <div className="md:col-span-2">
                  <button
                    type="button"
                    onClick={() => window.print()}
                    disabled={loadingData || studentsToPrint.length === 0}
                    className="w-full bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-300 text-white font-semibold px-4 py-2.5 rounded-xl text-sm flex items-center justify-center gap-2 transition cursor-pointer shadow-sm"
                  >
                    <Printer className="w-4 h-4" />
                    <span>Cetak / PDF</span>
                  </button>
                </div>
              </div>

              <div className="pt-3 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-slate-700">
                <div className="flex flex-wrap items-center gap-5">
                  <label className="inline-flex items-center gap-2 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={showKop}
                      onChange={(e) => setShowKop(e.target.checked)}
                      className="w-4 h-4 rounded accent-blue-700"
                    />
                    <span>Tampilkan Kop Sekolah</span>
                  </label>
                  <label className="inline-flex items-center gap-2 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={showIdentitas}
                      onChange={(e) => setShowIdentitas(e.target.checked)}
                      className="w-4 h-4 rounded accent-blue-700"
                    />
                    <span>Sertakan Lembar Identitas (Foto 3 x 4)</span>
                  </label>
                </div>

                <p className="text-[11px] text-slate-500 flex items-center gap-1.5">
                  <Info className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                  <span>
                    Di dialog cetak browser, matikan{" "}
                    <strong>Headers and footers</strong> dan pilih tujuan{" "}
                    <strong>Save as PDF</strong> jika ingin menyimpan file.
                  </span>
                </p>
              </div>

              {!loadingData && incompleteCount > 0 && (
                <div className="bg-amber-50 border border-amber-200 rounded-xl px-3.5 py-2.5 text-xs text-amber-800 flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 text-amber-600" />
                  <span>
                    Catatan: <strong>{incompleteCount} siswa</strong> belum
                    memiliki nilai lengkap di semua mata pelajaran (
                    {classSubjects.length} mapel). Rapor tetap bisa
                    dipratinjau/dicetak.
                  </span>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Area Pratinjau & Cetak Dokumen */}
        {!initLoading && settings && selectedClass && (
          <div className="print:p-0">
            {loadingData ? (
              <div className="bg-white rounded-2xl border border-slate-200 p-16 flex items-center justify-center gap-2 text-slate-500 text-sm print:hidden">
                <Loader2 className="w-5 h-5 animate-spin text-blue-600" />
                <span>Menyusun pratinjau rapor...</span>
              </div>
            ) : studentsToPrint.length === 0 ? (
              <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center text-sm text-slate-500 print:hidden">
                Belum ada siswa untuk dicetak pada kelas{" "}
                <strong>{selectedClass.namaKelas}</strong>.
              </div>
            ) : (
              <div className="overflow-x-auto pb-8 print:overflow-visible print:pb-0">
                {studentsToPrint.map((student, idx) => (
                  <RaporDocument
                    key={student.id}
                    settings={settings}
                    cls={selectedClass}
                    student={student}
                    subjects={classSubjects}
                    gradesBySubject={gradesByStudentSubject[student.id] || {}}
                    report={reportsByStudent[student.id] || null}
                    waliKelas={waliKelasInfo}
                    showKop={showKop}
                    showIdentitas={showIdentitas}
                    paperSize={paperSize}
                    isLastStudent={idx === studentsToPrint.length - 1}
                  />
                ))}
              </div>
            )}
          </div>
        )}
      </DashboardLayout>
    </ProtectedRoute>
  );
}

export default function CetakRaporPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center bg-slate-50 gap-2 text-slate-500 text-sm">
          <Loader2 className="w-5 h-5 animate-spin text-blue-600" />
          <span>Memuat halaman cetak...</span>
        </div>
      }
    >
      <CetakRaporContent />
    </Suspense>
  );
}
