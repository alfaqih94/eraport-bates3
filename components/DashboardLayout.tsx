"use client";

import { ReactNode, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { signOut } from "firebase/auth";
import {
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  where,
} from "firebase/firestore";
import { auth, db } from "@/lib/firebase";
import { useAuth } from "@/context/AuthContext";
import FloatingToast, { useToast } from "@/components/FloatingToast";
import {
  BookOpen,
  Building2,
  ClipboardList,
  FileSpreadsheet,
  GraduationCap,
  LayoutDashboard,
  Loader2,
  LogOut,
  Menu,
  Printer,
  School,
  UserCheck,
  X,
  type LucideIcon,
} from "lucide-react";

interface DashboardLayoutProps {
  title: string;
  children: ReactNode;
}

interface NavItem {
  label: string;
  href: string;
  icon: LucideIcon;
  exact?: boolean;
}

const ADMIN_MENU: NavItem[] = [
  { label: "Dashboard", href: "/admin", icon: LayoutDashboard, exact: true },
  { label: "Profil Sekolah & TA", href: "/admin/settings", icon: Building2 },
  { label: "Data Kelas", href: "/admin/kelas", icon: School },
  { label: "Mata Pelajaran", href: "/admin/mapel", icon: BookOpen },
  { label: "Data Guru", href: "/admin/guru", icon: UserCheck },
  { label: "Data Siswa", href: "/admin/siswa", icon: GraduationCap },
  { label: "Cetak Rapor", href: "/admin/cetak", icon: Printer },
];

export default function DashboardLayout({
  title,
  children,
}: DashboardLayoutProps) {
  const { profile } = useAuth();
  const { toast, showToast, clearToast } = useToast();
  const pathname = usePathname();
  const router = useRouter();

  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [schoolName, setSchoolName] = useState("e-Rapor SD");
  const [isWaliKelas, setIsWaliKelas] = useState(false);

  // Tutup sidebar HP otomatis saat berpindah halaman
  useEffect(() => {
    setSidebarOpen(false);
  }, [pathname]);

  // Kunci scroll halaman belakang saat sidebar HP terbuka
  useEffect(() => {
    if (!sidebarOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [sidebarOpen]);

  // Tutup sidebar saat tombol Escape ditekan
  useEffect(() => {
    if (!sidebarOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setSidebarOpen(false);
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [sidebarOpen]);

  // Ambil nama sekolah & status Wali Kelas dari Firestore
  useEffect(() => {
    let active = true;

    async function loadSidebarMeta() {
      try {
        const settingsSnap = await getDoc(doc(db, "settings", "sekolah"));
        if (active && settingsSnap.exists()) {
          const data = settingsSnap.data() as { namaSekolah?: string };
          if (data.namaSekolah?.trim()) {
            setSchoolName(data.namaSekolah.trim());
          }
        }
      } catch {
        // Biarkan nama default jika pengaturan belum tersedia
      }

      if (profile?.role === "guru" && profile?.uid) {
        try {
          const waliSnap = await getDocs(
            query(
              collection(db, "classes"),
              where("waliKelasId", "==", profile.uid),
            ),
          );
          if (active) {
            setIsWaliKelas(!waliSnap.empty || Boolean(profile?.waliKelasId));
          }
        } catch {
          if (active) {
            setIsWaliKelas(Boolean(profile?.waliKelasId));
          }
        }
      } else if (active) {
        setIsWaliKelas(false);
      }
    }

    loadSidebarMeta();

    return () => {
      active = false;
    };
  }, [profile?.role, profile?.uid, profile?.waliKelasId]);

  const activeRole: "admin" | "guru" =
    profile?.role === "admin" || pathname.startsWith("/admin")
      ? "admin"
      : "guru";

  const menuItems = useMemo<NavItem[]>(() => {
    if (activeRole === "admin") return ADMIN_MENU;

    const items: NavItem[] = [
      { label: "Dashboard", href: "/guru", icon: LayoutDashboard, exact: true },
      { label: "Tujuan Pembelajaran", href: "/guru/tp", icon: BookOpen },
      { label: "Input Nilai", href: "/guru/nilai", icon: ClipboardList },
    ];

    if (isWaliKelas) {
      items.push(
        {
          label: "Data Wali Kelas",
          href: "/guru/wali-kelas",
          icon: FileSpreadsheet,
        },
        { label: "Cetak Rapor PDF", href: "/guru/cetak", icon: Printer },
      );
    }

    return items;
  }, [activeRole, isWaliKelas]);

  const userName = profile?.nama?.trim() || "Pengguna";
  const userInitial = userName.charAt(0).toUpperCase();
  const roleLabel =
    profile?.role === "admin"
      ? "Administrator"
      : profile?.role === "guru"
        ? isWaliKelas
          ? "Guru • Wali Kelas"
          : "Guru"
        : activeRole === "admin"
          ? "Administrator"
          : "Pengguna";

  const isActiveLink = (item: NavItem) => {
    if (item.exact) return pathname === item.href;
    return pathname === item.href || pathname.startsWith(`${item.href}/`);
  };

  const handleLogout = async () => {
    if (loggingOut) return;
    setLoggingOut(true);
    try {
      await signOut(auth);
      setSidebarOpen(false);
      router.replace("/login");
    } catch (err) {
      console.error("Gagal keluar:", err);
      showToast(
        "error",
        "Gagal keluar dari akun. Periksa koneksi internet Anda.",
      );
      setLoggingOut(false);
    }
  };

  return (
    <>
      <div className="relative flex min-h-screen min-h-[100dvh] text-slate-900 print:block print:bg-white">
        {/* Latar Ambient Pearl-Sapphire (selaras dengan halaman Login) */}
        <div
          aria-hidden="true"
          className="ambient-bg pointer-events-none fixed inset-0 -z-10 overflow-hidden bg-gradient-to-br from-slate-100 via-blue-50/75 to-indigo-100/65 print:hidden"
        >
          <div className="absolute inset-0 bg-[radial-gradient(#94a3b8_0.8px,transparent_0.8px)] [background-size:28px_28px] opacity-[0.2]" />
          <div className="absolute -top-36 left-[12%] h-[28rem] w-[28rem] rounded-full bg-sky-300/35 blur-3xl" />
          <div className="absolute top-[16%] -right-32 h-[30rem] w-[30rem] rounded-full bg-indigo-300/28 blur-3xl" />
          <div className="absolute -bottom-36 left-[35%] h-96 w-96 rounded-full bg-amber-200/25 blur-3xl" />
        </div>

        {/* Overlay gelap di belakang sidebar (khusus HP / tablet) */}
        {sidebarOpen && (
          <div
            className="fixed inset-0 z-40 touch-none bg-slate-900/40 backdrop-blur-[2px] lg:hidden print:hidden"
            onClick={() => setSidebarOpen(false)}
            aria-hidden="true"
          />
        )}

        {/* Sidebar Glass: Header & User+Keluar terkunci, hanya <nav> yang bisa di-scroll */}
        <aside
          className={`glass-panel fixed top-0 bottom-0 left-0 z-50 flex max-h-[100dvh] w-72 max-w-[85vw] flex-col overflow-hidden border-r shadow-[0_20px_60px_-15px_rgba(15,23,42,0.22)] transition-transform duration-200 ease-out print:hidden ${
            sidebarOpen ? "translate-x-0" : "-translate-x-full"
          } lg:sticky lg:top-0 lg:bottom-auto lg:h-screen lg:w-64 lg:max-w-none lg:shrink-0 lg:translate-x-0 lg:shadow-none lg:supports-[height:100dvh]:h-[100dvh]`}
        >
          {/* 1. Header Logo (tetap di atas) */}
          <div className="flex shrink-0 items-center justify-between gap-2 border-b border-slate-200/60 px-4 py-4">
            <div className="flex min-w-0 items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-slate-900 via-blue-900 to-blue-700 text-white shadow-[0_10px_22px_-8px_rgba(30,58,138,0.5),inset_0_1px_0_rgba(255,255,255,0.28)] ring-2 ring-white/75">
                <GraduationCap className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <p className="truncate text-sm font-bold leading-tight tracking-tight text-slate-900">
                  sistem e-Raport
                </p>
                <p className="truncate text-[11px] font-medium text-slate-500">
                  {schoolName}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setSidebarOpen(false)}
              className="shrink-0 rounded-xl p-1.5 text-slate-500 transition hover:bg-white/80 hover:text-slate-800 lg:hidden"
              aria-label="Tutup menu"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          {/* 2. Daftar Menu (HANYA bagian ini yang di-scroll) */}
          <nav className="min-h-0 flex-1 space-y-1.5 overflow-y-auto overscroll-contain px-3 py-4">
            <p className="px-3 pb-1 text-[10px] font-bold tracking-[0.14em] text-slate-400 uppercase">
              {activeRole === "admin" ? "Panel Admin" : "Panel Guru"}
            </p>

            {menuItems.map((item) => {
              const Icon = item.icon;
              const active = isActiveLink(item);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setSidebarOpen(false)}
                  className={`group flex items-center gap-3 rounded-2xl px-3.5 py-2.5 text-sm font-medium transition-all ${
                    active
                      ? "bg-gradient-to-r from-slate-900 via-blue-900 to-blue-800 font-semibold text-white shadow-[0_10px_22px_-10px_rgba(15,23,42,0.55),inset_0_1px_0_rgba(255,255,255,0.2)]"
                      : "text-slate-600 hover:bg-white/75 hover:text-slate-900 hover:shadow-sm"
                  }`}
                >
                  <Icon
                    className={`h-4 w-4 shrink-0 transition ${
                      active
                        ? "text-sky-200"
                        : "text-slate-400 group-hover:text-blue-700"
                    }`}
                  />
                  <span className="truncate">{item.label}</span>
                </Link>
              );
            })}
          </nav>

          {/* 3. Footer User & Tombol Keluar (selalu terlihat di dasar layar HP & Desktop) */}
          <div className="shrink-0 border-t border-slate-200/60 bg-white/50 px-3 pt-3 pb-[max(0.875rem,env(safe-area-inset-bottom))]">
            <div className="mb-2.5 flex min-w-0 items-center gap-2.5 rounded-2xl border border-white/85 bg-white/70 px-2.5 py-2 shadow-sm">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-blue-100 to-indigo-100 text-xs font-bold text-blue-800 ring-1 ring-white">
                {userInitial}
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm leading-tight font-semibold text-slate-800">
                  {userName}
                </p>
                <p className="mt-0.5 truncate text-[11px] font-medium text-slate-500">
                  {roleLabel}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={handleLogout}
              disabled={loggingOut}
              className="flex min-h-[44px] w-full cursor-pointer items-center justify-center gap-2 rounded-2xl border border-red-200/80 bg-red-50/80 px-3 py-2.5 text-sm font-semibold text-red-700 transition hover:bg-red-100/90 active:bg-red-200/80 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {loggingOut ? (
                <Loader2 className="h-4 w-4 shrink-0 animate-spin" />
              ) : (
                <LogOut className="h-4 w-4 shrink-0" />
              )}
              <span>{loggingOut ? "Keluar..." : "Keluar"}</span>
            </button>
          </div>
        </aside>

        {/* Kolom Konten Utama */}
        <div className="flex min-w-0 flex-1 flex-col print:block">
          {/* Topbar Glass */}
          <header className="glass-panel sticky top-0 z-30 flex h-14 sm:h-16 shrink-0 items-center justify-between gap-3 border-b px-3 sm:px-6 print:hidden">
            <div className="flex min-w-0 items-center gap-3">
              <button
                type="button"
                onClick={() => setSidebarOpen(true)}
                className="-ml-1 shrink-0 rounded-xl border border-white/80 bg-white/70 p-2 text-slate-700 shadow-sm transition hover:bg-white lg:hidden"
                aria-label="Buka menu"
              >
                <Menu className="h-5 w-5" />
              </button>
              <h1 className="truncate text-base font-bold tracking-tight text-slate-900 sm:text-lg">
                {title}
              </h1>
            </div>

            <div className="hidden min-w-0 items-center gap-2.5 rounded-full border border-white/90 bg-white/65 py-1 pr-1.5 pl-3.5 shadow-sm sm:flex">
              <span className="truncate text-xs font-semibold text-slate-700">
                {userName}
              </span>
              <span className="shrink-0 rounded-full bg-gradient-to-r from-slate-900 to-blue-800 px-2.5 py-0.5 text-[10px] font-semibold text-white">
                {roleLabel}
              </span>
            </div>
          </header>

          {/* Isi Halaman */}
          <main className="mx-auto w-full max-w-7xl flex-1 p-3 sm:p-6 print:max-w-none print:p-0">
            {children}
          </main>
          {/* Footer */}
          <footer className="relative z-10 w-full shrink-0 px-4 pt-1 pb-[max(0.75rem,env(safe-area-inset-bottom))] text-center print:hidden">
            <p className="text-xs tracking-wide text-slate-500">
              Dikembangkan oleh{" "}
              <span className="font-semibold text-slate-700">
                ABD. FAQIH, S.Pd.
              </span>
            </p>
          </footer>
        </div>
      </div>

      <FloatingToast toast={toast} onClose={clearToast} />
    </>
  );
}
