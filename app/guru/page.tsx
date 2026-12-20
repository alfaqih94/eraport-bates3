"use client";

import { useEffect, useState } from "react";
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
import ProtectedRoute from "@/components/ProtectedRoute";
import DashboardLayout from "@/components/DashboardLayout";
import {
  HeroGraphic,
  InteractiveBarChart,
  ProgressRing,
  type BarChartDatum,
} from "@/components/ProgressCharts";
import { useAuth } from "@/context/AuthContext";
import { ClassData, SchoolSettings } from "@/types";
import {
  AlertCircle,
  ArrowRight,
  BookOpen,
  Check,
  ClipboardList,
  FileText,
  Loader2,
  Printer,
  School,
  Users,
} from "lucide-react";

interface RawSubjectDoc {
  id: string;
  namaMapel?: string;
  kodeMapel?: string;
  tingkatList?: number[];
  urutan?: number;
}

interface RawGradeDoc {
  studentId?: string;
  subjectId?: string;
  classId?: string;
  nilaiAkhir?: number | null;
}

interface RawTPDoc {
  subjectId?: string;
  tingkat?: number;
  semester?: string;
}

interface RawReportDoc {
  studentId?: string;
  sakit?: number;
  izin?: number;
  alfa?: number;
  catatanWali?: string;
  ekstrakurikuler?: unknown[];
}

interface RawAssignment {
  classId?: string;
  subjectIds?: string[];
}

function shortSubjectLabel(s: RawSubjectDoc): string {
  if (s.kodeMapel?.trim()) {
    return s.kodeMapel.trim().toUpperCase().slice(0, 6);
  }
  const words = (s.namaMapel || "MP").trim().split(/\s+/);
  if (words.length === 1) return words[0].slice(0, 5).toUpperCase();
  return words
    .map((w) => w[0])
    .join("")
    .slice(0, 5)
    .toUpperCase();
}

export default function GuruDashboardPage() {
  const { profile } = useAuth();
  const [loading, setLoading] = useState(true);
  const [settings, setSettings] = useState<SchoolSettings | null>(null);
  const [waliClass, setWaliClass] = useState<ClassData | null>(null);

  const [stats, setStats] = useState({
    kelasCount: 0,
    siswaCount: 0,
    tpCount: 0,
    filledGrades: 0,
    targetGrades: 0,
    avgScore: null as number | null,
  });
  const [subjectBars, setSubjectBars] = useState<BarChartDatum[]>([]);
  const [waliStats, setWaliStats] = useState({
    totalStudents: 0,
    attendanceFilled: 0,
    notesFilled: 0,
    ekskulFilled: 0,
  });

  useEffect(() => {
    async function loadDashboard() {
      try {
        const [settingsSnap, classesSnap, studentsSnap, subjectsSnap, tpSnap] =
          await Promise.all([
            getDoc(doc(db, "settings", "sekolah")),
            getDocs(collection(db, "classes")),
            getDocs(collection(db, "students")),
            getDocs(collection(db, "subjects")),
            getDocs(collection(db, "learning_objectives")),
          ]);

        let activeSettings: SchoolSettings | null = null;
        if (settingsSnap.exists()) {
          activeSettings = settingsSnap.data() as SchoolSettings;
          setSettings(activeSettings);
        }

        const allClasses: ClassData[] = classesSnap.docs.map((d) => ({
          ...(d.data() as Omit<ClassData, "id">),
          id: d.id,
        }));

        // Deteksi Wali Kelas (kompatibel baik via classes.waliKelasId maupun profile.waliKelasId)
        const ownClass =
          allClasses.find(
            (c) => Boolean(profile?.uid) && c.waliKelasId === profile?.uid,
          ) ||
          (profile?.waliKelasId
            ? allClasses.find((c) => c.id === profile.waliKelasId) || null
            : null);
        setWaliClass(ownClass);

        const subjectList: RawSubjectDoc[] = subjectsSnap.docs
          .map((d) => ({
            ...(d.data() as Omit<RawSubjectDoc, "id">),
            id: d.id,
          }))
          .sort((a, b) => {
            const ua = typeof a.urutan === "number" ? a.urutan : 99;
            const ub = typeof b.urutan === "number" ? b.urutan : 99;
            if (ua !== ub) return ua - ub;
            return (a.namaMapel || "").localeCompare(b.namaMapel || "", "id");
          });

        const studentDocs = studentsSnap.docs.map((d) => ({
          id: d.id,
          classId: String(d.data().classId || ""),
        }));

        // Kelompokkan siswa per kelas
        const studentsByClass = new Map<string, Set<string>>();
        for (const s of studentDocs) {
          if (!s.classId) continue;
          const set = studentsByClass.get(s.classId) || new Set<string>();
          set.add(s.id);
          studentsByClass.set(s.classId, set);
        }

        // Baca penugasan mengajar bila tersedia pada profil (defensif)
        const profileRaw = (profile || {}) as unknown as Record<
          string,
          unknown
        >;
        const rawAssignments = Array.isArray(profileRaw.teachingAssignments)
          ? (profileRaw.teachingAssignments as RawAssignment[])
          : [];

        // Tentukan cakupan kelas & mapel untuk grafik
        const targetPairs: {
          classId: string;
          subjectId: string;
          tingkat?: number;
        }[] = [];
        const scopeClassIds = new Set<string>();

        if (rawAssignments.length > 0) {
          for (const a of rawAssignments) {
            if (!a.classId) continue;
            const cls = allClasses.find((c) => c.id === a.classId);
            if (!cls) continue;
            scopeClassIds.add(cls.id);
            const subjIds = Array.isArray(a.subjectIds) ? a.subjectIds : [];
            for (const sid of subjIds) {
              targetPairs.push({
                classId: cls.id,
                subjectId: sid,
                tingkat: cls.tingkat,
              });
            }
          }
        } else if (ownClass) {
          scopeClassIds.add(ownClass.id);
          const applicable = subjectList.filter(
            (m) =>
              !Array.isArray(m.tingkatList) ||
              m.tingkatList.length === 0 ||
              m.tingkatList.includes(ownClass.tingkat),
          );
          for (const m of applicable) {
            targetPairs.push({
              classId: ownClass.id,
              subjectId: m.id,
              tingkat: ownClass.tingkat,
            });
          }
        } else {
          allClasses.forEach((cls) => {
            scopeClassIds.add(cls.id);
            subjectList.forEach((m) => {
              if (
                !Array.isArray(m.tingkatList) ||
                m.tingkatList.length === 0 ||
                m.tingkatList.includes(cls.tingkat)
              ) {
                targetPairs.push({
                  classId: cls.id,
                  subjectId: m.id,
                  tingkat: cls.tingkat,
                });
              }
            });
          });
        }

        // Hitung jumlah siswa di cakupan
        const scopedStudents = new Set<string>();
        scopeClassIds.forEach((cid) => {
          studentsByClass.get(cid)?.forEach((sid) => scopedStudents.add(sid));
        });

        // Hitung TP sesuai semester aktif
        const tpDocs: RawTPDoc[] = tpSnap.docs.map((d) => d.data() as RawTPDoc);
        const tpBySubjectTingkat = new Map<string, number>();
        const activeSemester = activeSettings?.semester;

        let scopedTPCount = 0;
        for (const tp of tpDocs) {
          if (activeSemester && tp.semester && tp.semester !== activeSemester) {
            continue;
          }
          if (tp.subjectId && typeof tp.tingkat === "number") {
            const key = `${tp.subjectId}__${tp.tingkat}`;
            tpBySubjectTingkat.set(key, (tpBySubjectTingkat.get(key) || 0) + 1);
          }
          scopedTPCount++;
        }

        // Ambil nilai semester aktif secara defensif
        const filledByPair = new Map<string, Set<string>>();
        const scoreBySubject = new Map<
          string,
          { sum: number; count: number }
        >();
        let allSum = 0;
        let allCount = 0;

        if (activeSettings?.tahunAjaran && activeSettings?.semester) {
          try {
            const gradesSnap = await getDocs(
              query(
                collection(db, "grades"),
                where("tahunAjaran", "==", activeSettings.tahunAjaran),
                where("semester", "==", activeSettings.semester),
              ),
            );

            const studentToClass = new Map<string, string>();
            for (const s of studentDocs) {
              studentToClass.set(s.id, s.classId);
            }

            gradesSnap.docs.forEach((d) => {
              const g = d.data() as RawGradeDoc;
              if (
                typeof g.nilaiAkhir !== "number" ||
                !Number.isFinite(g.nilaiAkhir) ||
                !g.studentId ||
                !g.subjectId
              ) {
                return;
              }
              const cid = studentToClass.get(g.studentId) || g.classId;
              if (!cid) return;
              const pKey = `${cid}__${g.subjectId}`;
              const set = filledByPair.get(pKey) || new Set<string>();
              if (!set.has(g.studentId)) {
                set.add(g.studentId);
                filledByPair.set(pKey, set);
              }
            });
          } catch (err) {
            console.warn("Data nilai belum dapat dimuat:", err);
          }
        }

        // Agregasi per mata pelajaran untuk bar chart
        const subjectAgg = new Map<
          string,
          { filled: number; target: number; tp: number }
        >();

        for (const pair of targetPairs) {
          const studentSet =
            studentsByClass.get(pair.classId) || new Set<string>();
          const filledSet =
            filledByPair.get(`${pair.classId}__${pair.subjectId}`) ||
            new Set<string>();
          const filledInClass = Array.from(filledSet).filter((sid) =>
            studentSet.has(sid),
          ).length;

          const cur = subjectAgg.get(pair.subjectId) || {
            filled: 0,
            target: 0,
            tp: 0,
          };
          cur.filled += filledInClass;
          cur.target += studentSet.size;
          if (typeof pair.tingkat === "number") {
            cur.tp +=
              tpBySubjectTingkat.get(`${pair.subjectId}__${pair.tingkat}`) || 0;
          }
          subjectAgg.set(pair.subjectId, cur);
        }

        // Hitung rata-rata NA per mapel jika grades berhasil terbaca
        if (activeSettings?.tahunAjaran && activeSettings?.semester) {
          try {
            const gradesSnap = await getDocs(
              query(
                collection(db, "grades"),
                where("tahunAjaran", "==", activeSettings.tahunAjaran),
                where("semester", "==", activeSettings.semester),
              ),
            );
            gradesSnap.docs.forEach((d) => {
              const g = d.data() as RawGradeDoc;
              if (
                typeof g.nilaiAkhir !== "number" ||
                !Number.isFinite(g.nilaiAkhir) ||
                !g.subjectId ||
                !g.studentId ||
                !scopedStudents.has(g.studentId)
              ) {
                return;
              }
              if (!subjectAgg.has(g.subjectId)) return;
              const sAgg = scoreBySubject.get(g.subjectId) || {
                sum: 0,
                count: 0,
              };
              sAgg.sum += g.nilaiAkhir;
              sAgg.count++;
              scoreBySubject.set(g.subjectId, sAgg);
              allSum += g.nilaiAkhir;
              allCount++;
            });
          } catch {
            // Abaikan jika aturan akses membatasi
          }
        }

        let totalFilled = 0;
        let totalTarget = 0;
        let scopedTotalTP = 0;

        const bars: BarChartDatum[] = subjectList
          .filter((s) => subjectAgg.has(s.id))
          .map((s) => {
            const agg = subjectAgg.get(s.id)!;
            totalFilled += Math.min(agg.filled, agg.target);
            totalTarget += agg.target;
            scopedTotalTP += agg.tp;

            const pct =
              agg.target > 0
                ? Math.min(100, (agg.filled / agg.target) * 100)
                : 0;
            const sc = scoreBySubject.get(s.id);
            const avg = sc && sc.count > 0 ? sc.sum / sc.count : null;

            return {
              key: s.id,
              shortLabel: shortSubjectLabel(s),
              fullLabel: s.namaMapel || s.kodeMapel || "Mata Pelajaran",
              percent: pct,
              primaryStat: `${agg.filled} / ${agg.target} nilai • ${agg.tp} TP`,
              secondaryStat:
                avg !== null ? `Rata ${avg.toFixed(1)}` : undefined,
            };
          });

        // Progres Wali Kelas (khusus jika guru adalah Wali Kelas)
        if (
          ownClass &&
          activeSettings?.tahunAjaran &&
          activeSettings?.semester
        ) {
          const ownStudents =
            studentsByClass.get(ownClass.id) || new Set<string>();
          let attendanceFilled = 0;
          let notesFilled = 0;
          let ekskulFilled = 0;

          try {
            const reportsSnap = await getDocs(
              query(
                collection(db, "class_reports"),
                where("classId", "==", ownClass.id),
                where("tahunAjaran", "==", activeSettings.tahunAjaran),
                where("semester", "==", activeSettings.semester),
              ),
            );
            reportsSnap.docs.forEach((d) => {
              const r = d.data() as RawReportDoc;
              if (!r.studentId || !ownStudents.has(r.studentId)) return;
              if (
                typeof r.sakit === "number" ||
                typeof r.izin === "number" ||
                typeof r.alfa === "number"
              ) {
                attendanceFilled++;
              }
              if (typeof r.catatanWali === "string" && r.catatanWali.trim()) {
                notesFilled++;
              }
              if (
                Array.isArray(r.ekstrakurikuler) &&
                r.ekstrakurikuler.length > 0
              ) {
                ekskulFilled++;
              }
            });
          } catch (err) {
            console.warn("Data wali kelas belum dapat dimuat:", err);
          }

          setWaliStats({
            totalStudents: ownStudents.size,
            attendanceFilled,
            notesFilled,
            ekskulFilled,
          });
        }

        setStats({
          kelasCount: scopeClassIds.size || allClasses.length,
          siswaCount: scopedStudents.size || studentDocs.length,
          tpCount: scopedTotalTP || scopedTPCount,
          filledGrades: totalFilled,
          targetGrades: totalTarget,
          avgScore: allCount > 0 ? allSum / allCount : null,
        });
        setSubjectBars(bars);
      } catch (err) {
        console.error("Gagal memuat ringkasan guru:", err);
      } finally {
        setLoading(false);
      }
    }

    loadDashboard();
  }, [profile]);

  const gradePercent =
    stats.targetGrades > 0
      ? Math.min(100, (stats.filledGrades / stats.targetGrades) * 100)
      : 0;

  const attPercent =
    waliStats.totalStudents > 0
      ? Math.min(
          100,
          Math.round(
            (waliStats.attendanceFilled / waliStats.totalStudents) * 100,
          ),
        )
      : 0;
  const notePercent =
    waliStats.totalStudents > 0
      ? Math.min(
          100,
          Math.round((waliStats.notesFilled / waliStats.totalStudents) * 100),
        )
      : 0;
  const ekskulPercent =
    waliStats.totalStudents > 0
      ? Math.min(
          100,
          Math.round((waliStats.ekskulFilled / waliStats.totalStudents) * 100),
        )
      : 0;

  const workflowSteps = [
    {
      label: "Tujuan (TP)",
      href: "/guru/tp",
      done: stats.tpCount > 0,
      meta: `${stats.tpCount} TP`,
      enabled: true,
    },
    {
      label: "Input Nilai",
      href: "/guru/nilai",
      done: stats.targetGrades > 0 && gradePercent >= 100,
      meta: `${Math.round(gradePercent)}%`,
      enabled: true,
    },
    {
      label: "Wali Kelas",
      href: "/guru/wali-kelas",
      done:
        Boolean(waliClass) && waliStats.totalStudents > 0 && notePercent >= 100,
      meta: waliClass ? `${notePercent}%` : "Khusus Wali",
      enabled: Boolean(waliClass),
    },
    {
      label: "Cetak Rapor",
      href: "/guru/cetak",
      done: false,
      meta: waliClass ? "PDF" : "Khusus Wali",
      enabled: Boolean(waliClass),
    },
  ];

  const kpiCards = [
    {
      label: waliClass ? `Siswa ${waliClass.namaKelas}` : "Siswa",
      value: stats.siswaCount,
      icon: Users,
      iconBg: "from-blue-600 to-indigo-600",
    },
    {
      label: "Kelas Diampu",
      value: stats.kelasCount,
      icon: School,
      iconBg: "from-indigo-600 to-violet-600",
    },
    {
      label: "Tujuan (TP)",
      value: stats.tpCount,
      icon: BookOpen,
      iconBg: "from-amber-500 to-orange-500",
    },
    {
      label: "Nilai Selesai",
      value: stats.filledGrades,
      icon: ClipboardList,
      iconBg: "from-emerald-600 to-teal-500",
    },
  ];

  return (
    <ProtectedRoute allowedRoles={["guru"]}>
      <DashboardLayout title="Dashboard Guru">
        {/* Hero Glass Card */}
        <section className="glass-hero relative mb-5 overflow-hidden rounded-[26px] p-6 text-white sm:p-7">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-16 -right-12 h-56 w-56 rounded-full bg-emerald-400/20 blur-3xl"
          />
          <div className="relative flex items-center justify-between gap-6">
            <div className="min-w-0 space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                {waliClass && (
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-300/35 bg-emerald-400/20 px-3 py-1 text-[11px] font-semibold text-emerald-100 backdrop-blur-md">
                    <School className="h-3.5 w-3.5" />
                    Wali Kelas {waliClass.namaKelas} • Fase {waliClass.fase}
                  </span>
                )}
                {settings?.tahunAjaran && (
                  <span className="inline-flex items-center rounded-full border border-white/25 bg-white/10 px-3 py-1 text-[11px] font-semibold text-sky-100">
                    TA {settings.tahunAjaran} • Sem {settings.semester}
                  </span>
                )}
              </div>

              <div>
                <h2 className="truncate text-2xl font-bold tracking-tight sm:text-[26px]">
                  {profile?.nama || "Guru"}
                </h2>
                <p className="mt-1 truncate text-xs font-medium text-blue-100/85 sm:text-sm">
                  NIP. {profile?.nip || "-"}
                  {settings?.namaSekolah ? ` • ${settings.namaSekolah}` : ""}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-0.5">
                <Link
                  href="/guru/nilai"
                  className="inline-flex items-center gap-1.5 rounded-full bg-white px-4 py-1.5 text-xs font-bold text-slate-900 shadow-sm transition hover:bg-blue-50"
                >
                  Input Nilai
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
                {waliClass && (
                  <Link
                    href="/guru/cetak"
                    className="inline-flex items-center gap-1.5 rounded-full border border-white/30 bg-white/10 px-4 py-1.5 text-xs font-semibold text-white transition hover:bg-white/20"
                  >
                    Cetak PDF
                  </Link>
                )}
              </div>
            </div>

            <HeroGraphic variant="guru" />
          </div>
        </section>

        {/* Peringatan Ringkas bila TA belum diatur */}
        {!loading && !settings?.tahunAjaran && (
          <div className="glass-subcard mb-5 flex items-center gap-2.5 rounded-2xl border-amber-200/80 bg-amber-50/75 px-4 py-3 text-xs font-semibold text-amber-800">
            <AlertCircle className="h-4 w-4 shrink-0 text-amber-600" />
            <span>Tahun Ajaran belum diatur oleh Admin sekolah.</span>
          </div>
        )}

        {/* 4 Kartu KPI */}
        <section className="mb-5 grid grid-cols-2 gap-3.5 sm:gap-4 lg:grid-cols-4">
          {kpiCards.map((card) => {
            const Icon = card.icon;
            return (
              <div
                key={card.label}
                className="glass-card flex items-center justify-between gap-3 rounded-[22px] p-4 sm:p-5"
              >
                <div className="min-w-0">
                  <p className="truncate text-[11px] font-semibold tracking-wide text-slate-500 uppercase">
                    {card.label}
                  </p>
                  <div className="mt-1.5 text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">
                    {loading ? (
                      <Loader2 className="h-5 w-5 animate-spin text-slate-400" />
                    ) : (
                      card.value
                    )}
                  </div>
                </div>
                <div
                  className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br ${card.iconBg} text-white shadow-md sm:h-12 sm:w-12`}
                >
                  <Icon className="h-5 w-5 sm:h-6 sm:w-6" />
                </div>
              </div>
            );
          })}
        </section>

        {/* Visual Analytics Grid */}
        <section className="mb-5 grid grid-cols-1 gap-4 lg:grid-cols-12">
          {/* Kiri: Ring Progres Nilai + Mini Bars Wali Kelas */}
          <div className="glass-card flex flex-col justify-between gap-5 rounded-[24px] p-5 lg:col-span-5">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-bold tracking-tight text-slate-900">
                Progres Nilai
              </h3>
              {stats.avgScore !== null && (
                <span className="rounded-full bg-emerald-100/85 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700">
                  Rata {stats.avgScore.toFixed(1)}
                </span>
              )}
            </div>

            <div className="flex justify-center py-1">
              {loading ? (
                <div className="flex h-[152px] items-center justify-center">
                  <Loader2 className="h-7 w-7 animate-spin text-blue-700" />
                </div>
              ) : (
                <ProgressRing
                  percent={gradePercent}
                  label="Tuntas"
                  sublabel={
                    stats.targetGrades > 0
                      ? `${stats.filledGrades} / ${stats.targetGrades} nilai`
                      : "Menunggu data"
                  }
                  accent={gradePercent >= 100 ? "emerald" : "sapphire"}
                />
              )}
            </div>

            {!loading && waliClass && (
              <div className="space-y-2.5 rounded-2xl border border-white/80 bg-white/60 p-3.5">
                <div className="space-y-1">
                  <div className="flex justify-between text-[11px] font-semibold text-slate-700">
                    <span>Absensi (S/I/A)</span>
                    <span>{attPercent}%</span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200/80">
                    <div
                      className="transition-progress h-full rounded-full bg-gradient-to-r from-slate-900 to-blue-600 transition-all duration-700"
                      style={{ width: `${attPercent}%` }}
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <div className="flex justify-between text-[11px] font-semibold text-slate-700">
                    <span>Catatan Wali</span>
                    <span>{notePercent}%</span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200/80">
                    <div
                      className="transition-progress h-full rounded-full bg-gradient-to-r from-emerald-600 to-teal-400 transition-all duration-700"
                      style={{ width: `${notePercent}%` }}
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <div className="flex justify-between text-[11px] font-semibold text-slate-700">
                    <span>Ekstrakurikuler</span>
                    <span>
                      {waliStats.ekskulFilled} / {waliStats.totalStudents} siswa
                    </span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200/80">
                    <div
                      className="transition-progress h-full rounded-full bg-gradient-to-r from-amber-500 to-orange-400 transition-all duration-700"
                      style={{ width: `${ekskulPercent}%` }}
                    />
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Kanan: Grafik Batang Interaktif per Mapel */}
          <div className="glass-card rounded-[24px] p-5 lg:col-span-7">
            <div className="mb-4 flex items-center justify-between gap-2">
              <h3 className="text-sm font-bold tracking-tight text-slate-900">
                Progres per Mata Pelajaran
              </h3>
              <span className="text-[11px] font-medium text-slate-500">
                Sentuh / sorot batang
              </span>
            </div>

            {loading ? (
              <div className="flex h-52 items-center justify-center">
                <Loader2 className="h-6 w-6 animate-spin text-blue-700" />
              </div>
            ) : (
              <InteractiveBarChart
                items={subjectBars}
                emptyText="Belum ada mata pelajaran atau siswa yang terhubung dengan akun ini."
              />
            )}
          </div>
        </section>

        {/* Visual Stepper 4 Tahap + Akses Cepat */}
        <section className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
          {workflowSteps.map((step, idx) => {
            const Icon =
              idx === 0
                ? BookOpen
                : idx === 1
                  ? ClipboardList
                  : idx === 2
                    ? FileText
                    : Printer;

            const cardContent = (
              <>
                <div className="flex items-center justify-between">
                  <div
                    className={`flex h-10 w-10 items-center justify-center rounded-2xl ${
                      step.done
                        ? "bg-emerald-500 text-white"
                        : step.enabled
                          ? "bg-gradient-to-br from-slate-900 to-blue-800 text-white"
                          : "bg-slate-200 text-slate-400"
                    } shadow-sm`}
                  >
                    {step.done ? (
                      <Check className="h-5 w-5" />
                    ) : (
                      <Icon className="h-5 w-5" />
                    )}
                  </div>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                      step.done
                        ? "bg-emerald-100 text-emerald-700"
                        : step.enabled
                          ? "bg-white/80 text-slate-700 ring-1 ring-slate-200"
                          : "bg-slate-100 text-slate-400"
                    }`}
                  >
                    {step.meta}
                  </span>
                </div>

                <div className="mt-4 flex items-center justify-between gap-2">
                  <div>
                    <p className="text-[10px] font-bold tracking-wider text-slate-400 uppercase">
                      Tahap {idx + 1}
                    </p>
                    <p className="text-sm font-bold text-slate-900">
                      {step.label}
                    </p>
                  </div>
                  {step.enabled && (
                    <ArrowRight className="h-4 w-4 text-slate-400 transition group-hover:translate-x-0.5 group-hover:text-blue-700" />
                  )}
                </div>
              </>
            );

            return step.enabled ? (
              <Link
                key={step.label}
                href={step.href}
                className="glass-card group rounded-[22px] p-4 transition-all hover:-translate-y-0.5 hover:bg-white/75"
              >
                {cardContent}
              </Link>
            ) : (
              <div
                key={step.label}
                className="glass-subcard rounded-[22px] p-4 opacity-60"
              >
                {cardContent}
              </div>
            );
          })}
        </section>
      </DashboardLayout>
    </ProtectedRoute>
  );
}
