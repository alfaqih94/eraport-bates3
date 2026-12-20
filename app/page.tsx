"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/context/AuthContext";
import { Loader2, School } from "lucide-react";

export default function HomePage() {
  const { user, profile, loading } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (loading) return;

    if (!user || !profile) {
      router.replace("/login");
    } else if (profile.role === "admin") {
      router.replace("/admin");
    } else {
      router.replace("/guru");
    }
  }, [loading, user, profile, router]);

  return (
    <main className="min-h-screen bg-slate-50 flex flex-col items-center justify-center gap-3">
      <div className="w-12 h-12 rounded-2xl bg-blue-700 text-white flex items-center justify-center shadow-sm">
        <School className="w-7 h-7" />
      </div>
      <div className="flex items-center gap-2 text-slate-500 text-sm">
        <Loader2 className="w-4 h-4 animate-spin text-blue-600" />
        <span>Memuat sistem e-Raport</span>
      </div>
    </main>
  );
}
