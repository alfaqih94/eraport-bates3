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
  { label: "Profil Sekolah & TA", href: "/admin/sekolah", icon: Building2 },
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
            setIsWaliKelas(!waliSnap.empty);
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
      window.alert("Gagal keluar dari akun. Periksa koneksi internet Anda.");
      setLoggingOut(false);
    }
  };

  return (
    <div className="flex min-h-screen min-h-[100dvh] bg-slate-50 text-slate-900 print:block print:bg-white">
      {/* Overlay gelap di belakang sidebar (khusus HP / tablet) */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-40 touch-none bg-slate-900/50 backdrop-blur-[1px] lg:hidden print:hidden"
          onClick={() => setSidebarOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Sidebar: Header & User+Keluar terkunci, hanya <nav> yang bisa di-scroll */}
      <aside
        className={`fixed top-0 bottom-0 left-0 z-50 flex w-72 max-w-[85vw] max-h-[100dvh] flex-col overflow-hidden border-r border-slate-200 bg-white shadow-xl transition-transform duration-200 ease-out print:hidden ${
          sidebarOpen ? "translate-x-0" : "-translate-x-full"
        } lg:sticky lg:top-0 lg:bottom-auto lg:h-screen lg:supports-[height:100dvh]:h-[100dvh] lg:w-64 lg:max-w-none lg:translate-x-0 lg:shrink-0 lg:shadow-none`}
      >
        {/* 1. Header Logo (tetap di atas) */}
        <div className="flex shrink-0 items-center justify-between gap-2 border-b border-slate-200 px-4 py-3.5">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-blue-700 text-white shadow-sm">
              <GraduationCap className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <p className="truncate text-sm font-bold leading-tight text-slate-900">
                e-Rapor SD
              </p>
              <p className="truncate text-[11px] text-slate-500">
                {schoolName}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            className="shrink-0 rounded-lg p-1.5 text-slate-500 transition hover:bg-slate-100 hover:text-slate-700 lg:hidden"
            aria-label="Tutup menu"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* 2. Daftar Menu (HANYA bagian ini yang di-scroll) */}
        <nav className="min-h-0 flex-1 space-y-1 overflow-y-auto overscroll-contain px-3 py-3">
          <p className="px-3 pb-1.5 text-[10px] font-bold tracking-wider text-slate-400 uppercase">
            {activeRole === "admin" ? "Menu Admin" : "Menu Guru"}
          </p>

          {menuItems.map((item) => {
            const Icon = item.icon;
            const active = isActiveLink(item);
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setSidebarOpen(false)}
                className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition ${
                  active
                    ? "bg-blue-50 font-semibold text-blue-700"
                    : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                }`}
              >
                <Icon
                  className={`h-4 w-4 shrink-0 ${
                    active ? "text-blue-700" : "text-slate-400"
                  }`}
                />
                <span className="truncate">{item.label}</span>
              </Link>
            );
          })}
        </nav>

        {/* 3. Footer User & Tombol Keluar (selalu terlihat di dasar layar HP & Desktop) */}
        <div className="shrink-0 border-t border-slate-200 bg-white px-3 pt-3 pb-[max(0.875rem,env(safe-area-inset-bottom))]">
          <div className="mb-2.5 flex min-w-0 items-center gap-2.5 rounded-xl border border-slate-100 bg-slate-50 px-2.5 py-2">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-blue-100 text-xs font-bold text-blue-700">
              {userInitial}
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm leading-tight font-semibold text-slate-800">
                {userName}
              </p>
              <p className="mt-0.5 truncate text-[11px] text-slate-500">
                {roleLabel}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleLogout}
            disabled={loggingOut}
            className="flex min-h-[44px] w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-sm font-semibold text-red-700 transition hover:bg-red-100 active:bg-red-200 disabled:cursor-not-allowed disabled:opacity-60"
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
        {/* Topbar */}
        <header className="sticky top-0 z-30 flex h-14 shrink-0 items-center justify-between gap-3 border-b border-slate-200 bg-white/95 px-4 backdrop-blur sm:px-6 print:hidden">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="-ml-1.5 shrink-0 rounded-lg p-2 text-slate-600 transition hover:bg-slate-100 hover:text-slate-900 lg:hidden"
              aria-label="Buka menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <h1 className="truncate text-base font-bold text-slate-800 sm:text-lg">
              {title}
            </h1>
          </div>

          <div className="hidden min-w-0 items-center gap-2 sm:flex">
            <span className="truncate text-xs font-medium text-slate-600">
              {userName}
            </span>
            <span className="shrink-0 rounded-full bg-blue-50 px-2.5 py-0.5 text-[11px] font-semibold text-blue-700">
              {roleLabel}
            </span>
          </div>
        </header>

        {/* Isi Halaman */}
        <main className="flex-1 p-4 sm:p-6 print:p-0">{children}</main>
      </div>
    </div>
  );
}
