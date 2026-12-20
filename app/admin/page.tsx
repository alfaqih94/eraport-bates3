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
  GenderDonut,
  HeroGraphic,
  InteractiveBarChart,
  ProgressRing,
  type BarChartDatum,
} from "@/components/ProgressCharts";
import { useAuth } from "@/context/AuthContext";
import { SchoolSettings } from "@/types";
import {
  AlertCircle,
  ArrowRight,
  BookOpen,
  Check,
  GraduationCap,
  Loader2,
  School,
  ShieldCheck,
  Users,
} from "lucide-react";

interface RawClassDoc {
  id: string;
  namaKelas?: string;
  tingkat?: number;
  fase?: string;
}

interface RawSubjectDoc {
  id: string;
  tingkatList?: number[];
}

interface RawStudentDoc {
  id: string;
  classId?: string;
  jenisKelamin?: string;
  jk?: string;
  gender?: string;
}

interface RawGradeDoc {
  studentId?: string;
  subjectId?: string;
  classId?: string;
  nilaiAkhir?: number | null;
}

function detectGender(s: RawStudentDoc): "L" | "P" | "U" {
  const raw = String(s.jenisKelamin || s.jk || s.gender || "").trim();
  if (/^(l|laki|male|pria)/i.test(raw)) return "L";
  if (/^(p|perempuan|female|wanita)/i.test(raw)) return "P";
  return "U";
}

function shortClassLabel(namaKelas: string): string {
  const clean = namaKelas.replace(/^kelas\s+/i, "").trim();
  return clean.length > 6 ? clean.slice(0, 6) : clean || "-";
}

export default function AdminDashboardPage() {
  const { profile } = useAuth();
  const [loading, setLoading] = useState(true);
  const [settings, setSettings] = useState<SchoolSettings | null>(null);
  const [counts, setCounts] = useState({
    kelas: 0,
    guru: 0,
    siswa: 0,
    mapel: 0,
  });
  const [genderStats, setGenderStats] = useState({
    male: 0,
    female: 0,
    unknown: 0,
  });
  const [gradeProgress, setGradeProgress] = useState({
    filled: 0,
    target: 0,
    percent: 0,
    avgSchool: null as number | null,
  });
  const [classBars, setClassBars] = useState<BarChartDatum[]>([]);

  useEffect(() => {
    async function loadSummary() {
      try {
        const [settingsSnap, classesSnap, usersSnap, studentsSnap, mapelSnap] =
          await Promise.all([
            getDoc(doc(db, "settings", "sekolah")),
            getDocs(collection(db, "classes")),
            getDocs(collection(db, "users")),
            getDocs(collection(db, "students")),
            getDocs(collection(db, "subjects")),
          ]);

        let activeSettings: SchoolSettings | null = null;
        if (settingsSnap.exists()) {
          activeSettings = settingsSnap.data() as SchoolSettings;
          setSettings(activeSettings);
        }

        const guruCount = usersSnap.docs.filter(
          (d) => d.data().role === "guru" && d.data().aktif !== false,
        ).length;

        const classList: RawClassDoc[] = classesSnap.docs
          .map((d) => {
            const data = d.data() as Omit<RawClassDoc, "id">;
            return { ...data, id: d.id };
          })
          .sort((a, b) => {
            const ta = typeof a.tingkat === "number" ? a.tingkat : 99;
            const tb = typeof b.tingkat === "number" ? b.tingkat : 99;
            if (ta !== tb) return ta - tb;
            return (a.namaKelas || "").localeCompare(b.namaKelas || "", "id", {
              numeric: true,
            });
          });

        const subjectList: RawSubjectDoc[] = mapelSnap.docs.map((d) => {
          const data = d.data() as Omit<RawSubjectDoc, "id">;
          return { ...data, id: d.id };
        });

        const studentList: RawStudentDoc[] = studentsSnap.docs.map((d) => {
          const data = d.data() as Omit<RawStudentDoc, "id">;
          return { ...data, id: d.id };
        });

        // Hitung komposisi L/P
        let male = 0;
        let female = 0;
        let unknown = 0;
        const studentsByClass = new Map<string, Set<string>>();

        for (const s of studentList) {
          const g = detectGender(s);
          if (g === "L") male++;
          else if (g === "P") female++;
          else unknown++;

          if (s.classId) {
            const set = studentsByClass.get(s.classId) || new Set<string>();
            set.add(s.id);
            studentsByClass.set(s.classId, set);
          }
        }

        // Ambil nilai semester aktif secara defensif
        const studentClassMap = new Map<string, string>();
        for (const s of studentList) {
          if (s.classId) studentClassMap.set(s.id, s.classId);
        }

        const filledKeysByClass = new Map<string, Set<string>>();
        const scoreSumsByClass = new Map<
          string,
          { sum: number; count: number }
        >();
        let schoolScoreSum = 0;
        let schoolScoreCount = 0;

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
                !g.studentId ||
                !g.subjectId
              ) {
                return;
              }
              const cid = studentClassMap.get(g.studentId) || g.classId;
              if (!cid) return;

              const set = filledKeysByClass.get(cid) || new Set<string>();
              const pairKey = `${g.studentId}__${g.subjectId}`;
              if (!set.has(pairKey)) {
                set.add(pairKey);
                filledKeysByClass.set(cid, set);

                const agg = scoreSumsByClass.get(cid) || { sum: 0, count: 0 };
                agg.sum += g.nilaiAkhir;
                agg.count++;
                scoreSumsByClass.set(cid, agg);

                schoolScoreSum += g.nilaiAkhir;
                schoolScoreCount++;
              }
            });
          } catch (err) {
            console.warn("Progres nilai belum dapat dimuat:", err);
          }
        }

        // Susun bar chart per kelas
        let totalFilled = 0;
        let totalTarget = 0;

        const bars: BarChartDatum[] = classList.map((cls) => {
          const studentSet = studentsByClass.get(cls.id) || new Set<string>();
          const studentCount = studentSet.size;
          const applicableSubjects = subjectList.filter(
            (m) =>
              !Array.isArray(m.tingkatList) ||
              m.tingkatList.length === 0 ||
              (typeof cls.tingkat === "number" &&
                m.tingkatList.includes(cls.tingkat)),
          );
          const target = studentCount * applicableSubjects.length;
          const filled = filledKeysByClass.get(cls.id)?.size || 0;
          const pct = target > 0 ? Math.min(100, (filled / target) * 100) : 0;
          const agg = scoreSumsByClass.get(cls.id);
          const avg = agg && agg.count > 0 ? agg.sum / agg.count : null;

          totalFilled += Math.min(filled, target > 0 ? target : filled);
          totalTarget += target;

          const labelName = cls.namaKelas || `Kelas ${cls.tingkat ?? "-"}`;
          return {
            key: cls.id,
            shortLabel: shortClassLabel(labelName),
            fullLabel: `Kelas ${labelName.replace(/^kelas\s+/i, "")}`,
            percent: pct,
            primaryStat:
              target > 0
                ? `${filled} / ${target} nilai (${studentCount} siswa)`
                : `${studentCount} siswa`,
            secondaryStat: avg !== null ? `Rata ${avg.toFixed(1)}` : undefined,
          };
        });

        setCounts({
          kelas: classList.length,
          guru: guruCount,
          siswa: studentList.length,
          mapel: subjectList.length,
        });
        setGenderStats({ male, female, unknown });
        setGradeProgress({
          filled: totalFilled,
          target: totalTarget,
          percent:
            totalTarget > 0
              ? Math.min(100, (totalFilled / totalTarget) * 100)
              : 0,
          avgSchool:
            schoolScoreCount > 0 ? schoolScoreSum / schoolScoreCount : null,
        });
        setClassBars(bars);
      } catch (err) {
        console.error("Gagal memuat ringkasan:", err);
      } finally {
        setLoading(false);
      }
    }

    loadSummary();
  }, []);

  const summaryCards = [
    {
      label: "Kelas",
      value: counts.kelas,
      href: "/admin/kelas",
      icon: School,
      iconBg: "from-blue-600 to-indigo-600",
    },
    {
      label: "Guru Aktif",
      value: counts.guru,
      href: "/admin/guru",
      icon: Users,
      iconBg: "from-indigo-600 to-violet-600",
    },
    {
      label: "Siswa",
      value: counts.siswa,
      href: "/admin/siswa",
      icon: GraduationCap,
      iconBg: "from-emerald-600 to-teal-500",
    },
    {
      label: "Mata Pelajaran",
      value: counts.mapel,
      href: "/admin/mapel",
      icon: BookOpen,
      iconBg: "from-amber-500 to-orange-500",
    },
  ];

  const masterSteps = [
    {
      label: "Sekolah",
      href: "/admin/settings",
      done: Boolean(settings?.namaSekolah && settings?.tahunAjaran),
      meta: settings?.tahunAjaran ? "Siap" : "Belum",
    },
    {
      label: "Guru",
      href: "/admin/guru",
      done: counts.guru > 0,
      meta: `${counts.guru}`,
    },
    {
      label: "Kelas",
      href: "/admin/kelas",
      done: counts.kelas > 0,
      meta: `${counts.kelas}`,
    },
    {
      label: "Mapel",
      href: "/admin/mapel",
      done: counts.mapel > 0,
      meta: `${counts.mapel}`,
    },
    {
      label: "Siswa",
      href: "/admin/siswa",
      done: counts.siswa > 0,
      meta: `${counts.siswa}`,
    },
  ];

  const completedSteps = masterSteps.filter((s) => s.done).length;

  return (
    <ProtectedRoute allowedRoles={["admin"]}>
      <DashboardLayout title="Dashboard Admin">
        {/* Hero Glass Card */}
        <section className="glass-hero relative mb-5 overflow-hidden rounded-[26px] p-6 text-white sm:p-7">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-16 -right-12 h-56 w-56 rounded-full bg-sky-400/25 blur-3xl"
          />
          <div className="relative flex items-center justify-between gap-6">
            <div className="min-w-0 space-y-3">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-white/25 bg-white/12 px-3 py-1 text-[11px] font-semibold tracking-wide text-sky-100 backdrop-blur-md">
                <ShieldCheck className="h-3.5 w-3.5" />
                {settings?.tahunAjaran
                  ? `TA ${settings.tahunAjaran} • Semester ${settings.semester}`
                  : "Periode Belum Diatur"}
              </span>

              <div>
                <h2 className="truncate text-2xl font-bold tracking-tight sm:text-[26px]">
                  {profile?.nama || "Administrator"}
                </h2>
                <p className="mt-1 truncate text-xs font-medium text-blue-100/85 sm:text-sm">
                  {settings?.namaSekolah || "Lengkapi profil sekolah"}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-0.5">
                <Link
                  href="/admin/cetak"
                  className="inline-flex items-center gap-1.5 rounded-full bg-white px-4 py-1.5 text-xs font-bold text-slate-900 shadow-sm transition hover:bg-blue-50"
                >
                  Cetak Rapor
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
                <Link
                  href="/admin/settings"
                  className="inline-flex items-center gap-1.5 rounded-full border border-white/30 bg-white/10 px-4 py-1.5 text-xs font-semibold text-white transition hover:bg-white/20"
                >
                  Pengaturan
                </Link>
              </div>
            </div>

            <HeroGraphic variant="admin" />
          </div>
        </section>

        {/* Peringatan Ringkas jika Profil Belum Ada */}
        {!loading && !settings?.namaSekolah && (
          <Link
            href="/admin/settings"
            className="glass-subcard mb-5 flex items-center justify-between gap-3 rounded-2xl border-amber-200/80 bg-amber-50/75 px-4 py-3 text-xs font-semibold text-amber-800 transition hover:bg-amber-50"
          >
            <span className="flex items-center gap-2.5">
              <AlertCircle className="h-4 w-4 shrink-0 text-amber-600" />
              Lengkapi Profil Sekolah & Tahun Ajaran
            </span>
            <ArrowRight className="h-4 w-4 shrink-0" />
          </Link>
        )}

        {/* 4 Kartu KPI */}
        <section className="mb-5 grid grid-cols-2 gap-3.5 sm:gap-4 lg:grid-cols-4">
          {summaryCards.map((card) => {
            const Icon = card.icon;
            return (
              <Link
                key={card.label}
                href={card.href}
                className="glass-card group flex items-center justify-between gap-3 rounded-[22px] p-4 transition-all hover:-translate-y-0.5 hover:bg-white/75 sm:p-5"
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
                  className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br ${card.iconBg} text-white shadow-md transition group-hover:scale-105 sm:h-12 sm:w-12`}
                >
                  <Icon className="h-5 w-5 sm:h-6 sm:w-6" />
                </div>
              </Link>
            );
          })}
        </section>

        {/* Visual Analytics Grid */}
        <section className="mb-5 grid grid-cols-1 gap-4 lg:grid-cols-12">
          {/* Kiri: Ring Progres Sekolah + Donut Gender */}
          <div className="glass-card flex flex-col justify-between gap-5 rounded-[24px] p-5 lg:col-span-5">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-bold tracking-tight text-slate-900">
                Progres Penilaian
              </h3>
              {gradeProgress.avgSchool !== null && (
                <span className="rounded-full bg-blue-100/80 px-2.5 py-0.5 text-[11px] font-bold text-blue-800">
                  Rata {gradeProgress.avgSchool.toFixed(1)}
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
                  percent={gradeProgress.percent}
                  label="Selesai"
                  sublabel={
                    gradeProgress.target > 0
                      ? `${gradeProgress.filled} / ${gradeProgress.target} nilai`
                      : "Menunggu data"
                  }
                  accent={gradeProgress.percent >= 100 ? "emerald" : "sapphire"}
                />
              )}
            </div>

            {!loading && genderStats.male + genderStats.female > 0 && (
              <GenderDonut
                male={genderStats.male}
                female={genderStats.female}
                unknown={genderStats.unknown}
              />
            )}
          </div>

          {/* Kanan: Grafik Batang Interaktif per Kelas */}
          <div className="glass-card rounded-[24px] p-5 lg:col-span-7">
            <div className="mb-4 flex items-center justify-between gap-2">
              <h3 className="text-sm font-bold tracking-tight text-slate-900">
                Kelengkapan Nilai per Kelas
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
                items={classBars}
                emptyText="Tambahkan kelas, mapel, dan siswa untuk melihat grafik progres."
              />
            )}
          </div>
        </section>

        {/* Visual Stepper Data Master (tanpa teks panjang) */}
        <section className="glass-card rounded-[24px] p-5">
          <div className="mb-4 flex items-center justify-between gap-3">
            <h3 className="text-sm font-bold tracking-tight text-slate-900">
              Kesiapan Data Master
            </h3>
            <span className="rounded-full bg-white/80 px-2.5 py-0.5 text-[11px] font-bold text-slate-700 ring-1 ring-slate-200/80">
              {completedSteps} / {masterSteps.length}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-5">
            {masterSteps.map((step, idx) => (
              <Link
                key={step.label}
                href={step.href}
                className="glass-subcard flex items-center gap-2.5 rounded-2xl p-3 transition hover:bg-white/90"
              >
                <span
                  className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                    step.done
                      ? "bg-emerald-500 text-white shadow-sm"
                      : "bg-slate-200/90 text-slate-600"
                  }`}
                >
                  {step.done ? <Check className="h-3.5 w-3.5" /> : idx + 1}
                </span>
                <div className="min-w-0">
                  <p className="truncate text-xs font-bold text-slate-800">
                    {step.label}
                  </p>
                  <p
                    className={`text-[10px] font-semibold ${
                      step.done ? "text-emerald-600" : "text-slate-400"
                    }`}
                  >
                    {step.meta}
                  </p>
                </div>
              </Link>
            ))}
          </div>
        </section>
      </DashboardLayout>
    </ProtectedRoute>
  );
}
