"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { collection, doc, getDoc, getDocs } from "firebase/firestore";
import { db } from "@/lib/firebase";
import ProtectedRoute from "@/components/ProtectedRoute";
import DashboardLayout from "@/components/DashboardLayout";
import { useAuth } from "@/context/AuthContext";
import { SchoolSettings } from "@/types";
import {
  ShieldCheck,
  Users,
  GraduationCap,
  BookOpen,
  School,
  Settings,
  ArrowRight,
  AlertCircle,
  Loader2,
} from "lucide-react";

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

        if (settingsSnap.exists()) {
          setSettings(settingsSnap.data() as SchoolSettings);
        }

        const guruCount = usersSnap.docs.filter(
          (d) => d.data().role === "guru" && d.data().aktif !== false,
        ).length;

        setCounts({
          kelas: classesSnap.size,
          guru: guruCount,
          siswa: studentsSnap.size,
          mapel: mapelSnap.size,
        });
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
      label: "Total Kelas",
      value: counts.kelas,
      href: "/admin/kelas",
      icon: School,
      color: "text-blue-600 bg-blue-50",
    },
    {
      label: "Guru Aktif",
      value: counts.guru,
      href: "/admin/guru",
      icon: Users,
      color: "text-indigo-600 bg-indigo-50",
    },
    {
      label: "Total Siswa",
      value: counts.siswa,
      href: "/admin/siswa",
      icon: GraduationCap,
      color: "text-emerald-600 bg-emerald-50",
    },
    {
      label: "Mata Pelajaran",
      value: counts.mapel,
      href: "/admin/mapel",
      icon: BookOpen,
      color: "text-amber-600 bg-amber-50",
    },
  ];

  return (
    <ProtectedRoute allowedRoles={["admin"]}>
      <DashboardLayout title="Dashboard Administrator">
        <div className="bg-gradient-to-r from-blue-700 to-indigo-700 rounded-2xl p-6 text-white mb-6 shadow-sm">
          <div className="flex items-start gap-3">
            <div className="p-2.5 bg-white/15 rounded-xl shrink-0">
              <ShieldCheck className="w-6 h-6" />
            </div>
            <div>
              <h2 className="text-xl font-bold">
                Selamat datang, {profile?.nama}!
              </h2>
              <p className="text-blue-100 text-sm mt-1">
                {settings?.namaSekolah ? (
                  <>
                    <strong>{settings.namaSekolah}</strong> • TA{" "}
                    {settings.tahunAjaran} Semester {settings.semester}
                  </>
                ) : (
                  "Profil sekolah belum dilengkapi. Silakan atur pada menu Profil Sekolah & TA."
                )}
              </p>
            </div>
          </div>
        </div>

        {!loading && !settings?.namaSekolah && (
          <Link
            href="/admin/settings"
            className="mb-6 bg-amber-50 border border-amber-200 rounded-2xl p-4 flex items-center justify-between gap-3 text-amber-800 hover:bg-amber-100/70 transition"
          >
            <div className="flex items-center gap-3 text-sm">
              <AlertCircle className="w-5 h-5 shrink-0 text-amber-600" />
              <span>
                Lengkapi <strong>Profil Sekolah & Tahun Ajaran</strong> terlebih
                dahulu sebelum mulai penilaian.
              </span>
            </div>
            <ArrowRight className="w-4 h-4 shrink-0" />
          </Link>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
          {summaryCards.map((card) => {
            const Icon = card.icon;
            return (
              <Link
                key={card.label}
                href={card.href}
                className="bg-white rounded-2xl border border-slate-200 p-5 flex items-center gap-4 hover:border-blue-300 hover:shadow-sm transition"
              >
                <div
                  className={`w-12 h-12 rounded-xl flex items-center justify-center ${card.color}`}
                >
                  <Icon className="w-6 h-6" />
                </div>
                <div>
                  <p className="text-xs font-medium text-slate-500">
                    {card.label}
                  </p>
                  <p className="text-2xl font-bold text-slate-800">
                    {loading ? (
                      <Loader2 className="w-5 h-5 animate-spin text-slate-400 mt-1" />
                    ) : (
                      card.value
                    )}
                  </p>
                </div>
              </Link>
            );
          })}
        </div>

        {/* Urutan Pengisian Data Master */}
        <div className="bg-white rounded-2xl border border-slate-200 p-5">
          <h3 className="font-semibold text-slate-800 mb-3 flex items-center gap-2">
            <Settings className="w-4 h-4 text-blue-700" />
            <span>Urutan Ideal Pengisian Data Master</span>
          </h3>
          <ol className="text-sm text-slate-600 space-y-2 list-decimal list-inside">
            <li>
              <Link
                href="/admin/settings"
                className="text-blue-700 font-medium hover:underline"
              >
                Profil Sekolah & Tahun Ajaran
              </Link>{" "}
              — isi nama sekolah, kepala sekolah, dan semester aktif.
            </li>
            <li>
              <Link
                href="/admin/guru"
                className="text-blue-700 font-medium hover:underline"
              >
                Data Guru
              </Link>{" "}
              — tambahkan akun login guru kelas/mapel.
            </li>
            <li>
              <Link
                href="/admin/kelas"
                className="text-blue-700 font-medium hover:underline"
              >
                Data Kelas
              </Link>{" "}
              — buat kelas 1–6 dan pasangkan masing-masing Wali Kelas.
            </li>
            <li>
              <Link
                href="/admin/mapel"
                className="text-blue-700 font-medium hover:underline"
              >
                Mata Pelajaran
              </Link>{" "}
              — klik <em>Muat Template Mapel SD</em> untuk mengisi cepat.
            </li>
            <li>
              <Link
                href="/admin/siswa"
                className="text-blue-700 font-medium hover:underline"
              >
                Data Siswa
              </Link>{" "}
              — tambah manual atau unduh Template Excel lalu impor sekaligus.
            </li>
          </ol>
        </div>
      </DashboardLayout>
    </ProtectedRoute>
  );
}
