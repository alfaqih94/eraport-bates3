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
import { useAuth } from "@/context/AuthContext";
import { ClassData, SchoolSettings } from "@/types";
import {
  BookOpen,
  ClipboardList,
  FileText,
  UserCheck,
  Users,
  School,
  ArrowRight,
  AlertCircle,
  Loader2,
  Sparkles,
  Printer,
} from "lucide-react";

export default function GuruDashboardPage() {
  const { profile } = useAuth();
  const [loading, setLoading] = useState(true);
  const [settings, setSettings] = useState<SchoolSettings | null>(null);
  const [waliClass, setWaliClass] = useState<ClassData | null>(null);
  const [stats, setStats] = useState({
    kelasCount: 0,
    siswaCount: 0,
    tpCount: 0,
    gradeCount: 0,
  });

  useEffect(() => {
    async function loadDashboard() {
      try {
        const [settingsSnap, classesSnap, studentsSnap, tpSnap] =
          await Promise.all([
            getDoc(doc(db, "settings", "sekolah")),
            getDocs(collection(db, "classes")),
            getDocs(collection(db, "students")),
            getDocs(collection(db, "learning_objectives")),
          ]);

        let activeSettings: SchoolSettings | null = null;
        if (settingsSnap.exists()) {
          activeSettings = settingsSnap.data() as SchoolSettings;
          setSettings(activeSettings);
        }

        let ownClass: ClassData | null = null;
        if (profile?.waliKelasId) {
          const found = classesSnap.docs.find(
            (d) => d.id === profile.waliKelasId,
          );
          if (found) {
            ownClass = {
              ...(found.data() as Omit<ClassData, "id">),
              id: found.id,
            };
            setWaliClass(ownClass);
          }
        }

        const siswaCount = ownClass
          ? studentsSnap.docs.filter((d) => d.data().classId === ownClass!.id)
              .length
          : studentsSnap.size;

        let gradeCount = 0;
        if (activeSettings?.tahunAjaran && activeSettings?.semester) {
          const gradesSnap = await getDocs(
            query(
              collection(db, "grades"),
              where("tahunAjaran", "==", activeSettings.tahunAjaran),
              where("semester", "==", activeSettings.semester),
            ),
          );
          gradeCount = gradesSnap.size;
        }

        setStats({
          kelasCount: classesSnap.size,
          siswaCount,
          tpCount: tpSnap.size,
          gradeCount,
        });
      } catch (err) {
        console.error("Gagal memuat ringkasan guru:", err);
      } finally {
        setLoading(false);
      }
    }

    loadDashboard();
  }, [profile?.waliKelasId]);

  return (
    <ProtectedRoute allowedRoles={["guru"]}>
      <DashboardLayout title="Dashboard Guru">
        {/* Banner Sambutan */}
        <div className="bg-gradient-to-r from-emerald-600 to-teal-700 rounded-2xl p-6 text-white mb-6 shadow-sm">
          <div className="flex items-start gap-3">
            <div className="p-2.5 bg-white/15 rounded-xl shrink-0">
              <UserCheck className="w-6 h-6" />
            </div>
            <div className="space-y-1">
              <h2 className="text-xl font-bold">
                Selamat datang, {profile?.nama}!
              </h2>
              <p className="text-emerald-50 text-sm">
                NIP: {profile?.nip || "-"}
                {settings?.namaSekolah ? (
                  <>
                    {" "}
                    • <strong>{settings.namaSekolah}</strong> (TA{" "}
                    {settings.tahunAjaran} Semester {settings.semester})
                  </>
                ) : null}
              </p>
              {waliClass && (
                <div className="pt-1">
                  <span className="inline-flex items-center gap-1.5 bg-white/20 px-3 py-1 rounded-full text-xs font-semibold">
                    <School className="w-3.5 h-3.5" />
                    Wali Kelas {waliClass.namaKelas} (Fase {waliClass.fase})
                  </span>
                </div>
              )}
            </div>
          </div>
        </div>

        {!loading && !settings?.tahunAjaran && (
          <div className="mb-6 bg-amber-50 border border-amber-200 rounded-2xl p-4 flex items-center gap-3 text-amber-800 text-sm">
            <AlertCircle className="w-5 h-5 shrink-0 text-amber-600" />
            <span>
              Pengaturan Tahun Ajaran belum lengkap. Hubungi Admin sekolah untuk
              melengkapi menu Profil Sekolah & TA.
            </span>
          </div>
        )}

        {/* Kartu Ringkasan */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
          <div className="bg-white rounded-2xl border border-slate-200 p-5 flex items-center gap-4">
            <div className="w-11 h-11 rounded-xl bg-blue-50 text-blue-700 flex items-center justify-center shrink-0">
              <Users className="w-5 h-5" />
            </div>
            <div>
              <p className="text-xs font-medium text-slate-500">
                {waliClass
                  ? `Siswa Kelas ${waliClass.namaKelas}`
                  : "Total Siswa"}
              </p>
              <p className="text-2xl font-bold text-slate-800">
                {loading ? (
                  <Loader2 className="w-5 h-5 animate-spin text-slate-400 mt-1" />
                ) : (
                  stats.siswaCount
                )}
              </p>
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 p-5 flex items-center gap-4">
            <div className="w-11 h-11 rounded-xl bg-indigo-50 text-indigo-700 flex items-center justify-center shrink-0">
              <School className="w-5 h-5" />
            </div>
            <div>
              <p className="text-xs font-medium text-slate-500">Total Rombel</p>
              <p className="text-2xl font-bold text-slate-800">
                {loading ? (
                  <Loader2 className="w-5 h-5 animate-spin text-slate-400 mt-1" />
                ) : (
                  stats.kelasCount
                )}
              </p>
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 p-5 flex items-center gap-4">
            <div className="w-11 h-11 rounded-xl bg-amber-50 text-amber-700 flex items-center justify-center shrink-0">
              <BookOpen className="w-5 h-5" />
            </div>
            <div>
              <p className="text-xs font-medium text-slate-500">
                Tujuan Pembelajaran
              </p>
              <p className="text-2xl font-bold text-slate-800">
                {loading ? (
                  <Loader2 className="w-5 h-5 animate-spin text-slate-400 mt-1" />
                ) : (
                  stats.tpCount
                )}
              </p>
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 p-5 flex items-center gap-4">
            <div className="w-11 h-11 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
              <ClipboardList className="w-5 h-5" />
            </div>
            <div>
              <p className="text-xs font-medium text-slate-500">
                Nilai Tersimpan
              </p>
              <p className="text-2xl font-bold text-slate-800">
                {loading ? (
                  <Loader2 className="w-5 h-5 animate-spin text-slate-400 mt-1" />
                ) : (
                  stats.gradeCount
                )}
              </p>
            </div>
          </div>
        </div>

        {/* Kartu Navigasi Modul */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
          <Link
            href="/guru/tp"
            className="bg-white rounded-2xl border border-slate-200 p-5 hover:border-blue-300 hover:shadow-sm transition flex flex-col justify-between gap-4"
          >
            <div>
              <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-700 flex items-center justify-center mb-3">
                <BookOpen className="w-5 h-5" />
              </div>
              <h3 className="font-semibold text-slate-800 text-sm">
                Tujuan Pembelajaran
              </h3>
              <p className="text-xs text-slate-500 mt-1">
                Kelola lingkup materi per mapel, tingkat, dan semester.
              </p>
            </div>
            <span className="text-xs font-semibold text-blue-700 inline-flex items-center gap-1">
              Buka Modul <ArrowRight className="w-3.5 h-3.5" />
            </span>
          </Link>

          <Link
            href="/guru/nilai"
            className="bg-white rounded-2xl border border-slate-200 p-5 hover:border-emerald-300 hover:shadow-sm transition flex flex-col justify-between gap-4"
          >
            <div>
              <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center mb-3">
                <ClipboardList className="w-5 h-5" />
              </div>
              <h3 className="font-semibold text-slate-800 text-sm">
                Input Nilai Akademik
              </h3>
              <p className="text-xs text-slate-500 mt-1">
                Input skor TP & SAS, Nilai Akhir, dan deskripsi otomatis.
              </p>
            </div>
            <span className="text-xs font-semibold text-emerald-700 inline-flex items-center gap-1">
              Mulai Menilai <ArrowRight className="w-3.5 h-3.5" />
            </span>
          </Link>

          <Link
            href="/guru/wali-kelas"
            className="bg-white rounded-2xl border border-slate-200 p-5 hover:border-amber-300 hover:shadow-sm transition flex flex-col justify-between gap-4"
          >
            <div>
              <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-700 flex items-center justify-center mb-3">
                <FileText className="w-5 h-5" />
              </div>
              <h3 className="font-semibold text-slate-800 text-sm">
                Data Wali Kelas
              </h3>
              <p className="text-xs text-slate-500 mt-1">
                Isi absensi, ekstrakurikuler, catatan, dan unduh Leger Excel.
              </p>
            </div>
            <span className="text-xs font-semibold text-amber-700 inline-flex items-center gap-1">
              Kelola Kelas <ArrowRight className="w-3.5 h-3.5" />
            </span>
          </Link>

          <Link
            href="/guru/cetak"
            className="bg-white rounded-2xl border border-slate-200 p-5 hover:border-indigo-300 hover:shadow-sm transition flex flex-col justify-between gap-4"
          >
            <div>
              <div className="w-10 h-10 rounded-xl bg-indigo-50 text-indigo-700 flex items-center justify-center mb-3">
                <Printer className="w-5 h-5" />
              </div>
              <h3 className="font-semibold text-slate-800 text-sm">
                Cetak Rapor PDF
              </h3>
              <p className="text-xs text-slate-500 mt-1">
                Pratinjau & cetak rapor 1 siswa atau 1 kelas (A4 / F4).
              </p>
            </div>
            <span className="text-xs font-semibold text-indigo-700 inline-flex items-center gap-1">
              Buka Cetak <ArrowRight className="w-3.5 h-3.5" />
            </span>
          </Link>
        </div>

        {/* Urutan Pengisian */}
        <div className="bg-white rounded-2xl border border-slate-200 p-5">
          <h3 className="font-semibold text-slate-800 mb-2.5 flex items-center gap-2 text-sm">
            <Sparkles className="w-4 h-4 text-emerald-600" />
            <span>Alur Lengkap Pengolahan Rapor Guru</span>
          </h3>
          <ol className="text-xs sm:text-sm text-slate-600 space-y-1.5 list-decimal list-inside">
            <li>
              Buka{" "}
              <Link
                href="/guru/tp"
                className="text-blue-700 font-medium hover:underline"
              >
                Tujuan Pembelajaran
              </Link>{" "}
              dan tambahkan TP untuk setiap mapel yang diampu.
            </li>
            <li>
              Buka{" "}
              <Link
                href="/guru/nilai"
                className="text-blue-700 font-medium hover:underline"
              >
                Input Nilai
              </Link>
              , isi skor TP & SAS, periksa deskripsi otomatis, lalu klik{" "}
              <strong>Simpan Semua Nilai</strong>.
            </li>
            <li>
              Buka{" "}
              <Link
                href="/guru/wali-kelas"
                className="text-amber-700 font-medium hover:underline"
              >
                Data Wali Kelas
              </Link>{" "}
              untuk mengisi absensi (S/I/A), ekstrakurikuler, catatan wali
              kelas, serta keputusan kenaikan kelas (Semester Genap).
            </li>
            <li>
              Buka{" "}
              <Link
                href="/guru/cetak"
                className="text-indigo-700 font-medium hover:underline"
              >
                Cetak Rapor
              </Link>
              , pilih kertas A4/F4, lalu klik <strong>Cetak / PDF</strong>.
            </li>
          </ol>
        </div>
      </DashboardLayout>
    </ProtectedRoute>
  );
}
