"use client";

import { useEffect, useState, ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { collection, getDocs, query, where } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { useAuth } from "@/context/AuthContext";
import {
  School,
  LayoutDashboard,
  Users,
  GraduationCap,
  BookOpen,
  Settings,
  ClipboardList,
  FileText,
  Printer,
  LogOut,
  Menu,
  X,
  UserCheck,
} from "lucide-react";

interface NavItem {
  label: string;
  href: string;
  icon: React.ElementType;
  disabled?: boolean;
  badge?: string;
}

const adminMenu: NavItem[] = [
  { label: "Dashboard", href: "/admin", icon: LayoutDashboard },
  { label: "Profil Sekolah & TA", href: "/admin/settings", icon: Settings },
  { label: "Data Guru", href: "/admin/guru", icon: UserCheck },
  { label: "Data Kelas", href: "/admin/kelas", icon: School },
  { label: "Mata Pelajaran", href: "/admin/mapel", icon: BookOpen },
  { label: "Data Siswa", href: "/admin/siswa", icon: GraduationCap },
  { label: "Cetak Rapor", href: "/admin/cetak", icon: Printer },
];

const guruBaseMenu: NavItem[] = [
  { label: "Dashboard", href: "/guru", icon: LayoutDashboard },
  { label: "Tujuan Pembelajaran", href: "/guru/tp", icon: BookOpen },
  { label: "Input Nilai", href: "/guru/nilai", icon: ClipboardList },
];

const guruWaliMenu: NavItem[] = [
  { label: "Data Wali Kelas", href: "/guru/wali-kelas", icon: Users },
  { label: "Cetak Rapor", href: "/guru/cetak", icon: FileText },
];

export default function DashboardLayout({
  children,
  title,
}: {
  children: ReactNode;
  title: string;
}) {
  const { user, profile, logout } = useAuth();
  const pathname = usePathname();
  const router = useRouter();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [isWaliKelas, setIsWaliKelas] = useState(false);

  useEffect(() => {
    if (!user?.uid || profile?.role !== "guru") {
      setIsWaliKelas(false);
      return;
    }

    let cancelled = false;
    const q = query(
      collection(db, "classes"),
      where("waliKelasId", "==", user.uid),
    );

    getDocs(q)
      .then((snap) => {
        if (!cancelled) setIsWaliKelas(!snap.empty);
      })
      .catch((err) => {
        console.error("Gagal memeriksa status wali kelas:", err);
        if (!cancelled) setIsWaliKelas(false);
      });

    return () => {
      cancelled = true;
    };
  }, [user?.uid, profile?.role]);

  const menuItems: NavItem[] =
    profile?.role === "admin"
      ? adminMenu
      : [...guruBaseMenu, ...(isWaliKelas ? guruWaliMenu : [])];

  const handleLogout = async () => {
    await logout();
    router.replace("/login");
  };

  return (
    <div className="min-h-screen bg-slate-50 flex print:block print:min-h-0 print:bg-white">
      {sidebarOpen && (
        <div
          className="fixed inset-0 bg-slate-900/40 z-30 lg:hidden print:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      <aside
        className={`fixed lg:sticky top-0 left-0 z-40 h-screen w-64 bg-white border-r border-slate-200 flex flex-col transition-transform duration-200 ease-in-out print:hidden ${
          sidebarOpen ? "translate-x-0" : "-translate-x-full lg:translate-x-0"
        }`}
      >
        <div className="h-16 px-5 flex items-center justify-between border-b border-slate-200 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-blue-700 flex items-center justify-center text-white">
              <School className="w-5 h-5" />
            </div>
            <div>
              <p className="font-bold text-slate-800 text-sm leading-tight">
                e-Raport SD
              </p>
              <p className="text-[11px] text-slate-500">BATES3</p>
            </div>
          </div>
          <button
            onClick={() => setSidebarOpen(false)}
            className="lg:hidden p-1.5 text-slate-500 hover:bg-slate-100 rounded-lg"
            aria-label="Tutup menu"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="px-4 py-3 border-b border-slate-100 bg-slate-50/70">
          <span
            className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold ${
              profile?.role === "admin"
                ? "bg-indigo-100 text-indigo-700"
                : "bg-emerald-100 text-emerald-700"
            }`}
          >
            {profile?.role === "admin" ? "Panel Administrator" : "Panel Guru"}
          </span>
        </div>

        <nav className="flex-1 overflow-y-auto p-3 space-y-1">
          {menuItems.map((item) => {
            const Icon = item.icon;
            const isActive =
              item.href === "/admin" || item.href === "/guru"
                ? pathname === item.href
                : pathname.startsWith(item.href);

            if (item.disabled) {
              return (
                <div
                  key={item.href}
                  className="flex items-center justify-between px-3 py-2.5 rounded-xl text-sm text-slate-400 cursor-not-allowed select-none"
                >
                  <div className="flex items-center gap-3">
                    <Icon className="w-4 h-4" />
                    <span>{item.label}</span>
                  </div>
                  {item.badge && (
                    <span className="text-[10px] font-medium bg-slate-100 text-slate-500 px-2 py-0.5 rounded-md">
                      {item.badge}
                    </span>
                  )}
                </div>
              );
            }

            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setSidebarOpen(false)}
                className={`flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition ${
                  isActive
                    ? "bg-blue-50 text-blue-700"
                    : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                }`}
              >
                <Icon className="w-4 h-4" />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>

        <div className="p-3 border-t border-slate-200 space-y-2 shrink-0">
          <div className="px-3 py-2 rounded-xl bg-slate-50">
            <p className="text-sm font-semibold text-slate-800 truncate">
              {profile?.nama}
            </p>
            <p className="text-xs text-slate-500 truncate">{profile?.email}</p>
          </div>
          <button
            onClick={handleLogout}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-xl text-sm font-medium text-red-600 hover:bg-red-50 transition cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            <span>Keluar</span>
          </button>
        </div>
      </aside>

      <div className="flex-1 flex flex-col min-w-0 print:block">
        <header className="h-16 bg-white border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between sticky top-0 z-20 print:hidden">
          <div className="flex items-center gap-3">
            <button
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden p-2 -ml-2 text-slate-600 hover:bg-slate-100 rounded-lg"
              aria-label="Buka menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <h1 className="text-lg font-bold text-slate-800 truncate">
              {title}
            </h1>
          </div>
          <div className="text-right hidden sm:block">
            <p className="text-xs font-medium text-slate-700">
              {profile?.nama}
            </p>
            <p className="text-[11px] text-slate-400 uppercase tracking-wide">
              {profile?.role}
            </p>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 max-w-7xl w-full mx-auto print:p-0 print:m-0 print:max-w-none">
          {children}
        </main>
      </div>
    </div>
  );
}
