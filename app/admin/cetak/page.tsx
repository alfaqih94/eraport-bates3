"use client";

import { Suspense } from "react";
import ProtectedRoute from "@/components/ProtectedRoute";
import DashboardLayout from "@/components/DashboardLayout";
import CetakRaporPanel from "@/components/CetakRaporPanel";
import { Loader2 } from "lucide-react";

export default function AdminCetakRaporPage() {
  return (
    <ProtectedRoute allowedRoles={["admin"]}>
      <DashboardLayout title="Cetak Rapor (Semua Kelas)">
        <Suspense
          fallback={
            <div className="glass-card flex items-center justify-center gap-2.5 rounded-[24px] p-16 text-sm text-slate-500">
              <Loader2 className="h-5 w-5 animate-spin text-blue-700" />
              <span>Memuat halaman cetak rapor...</span>
            </div>
          }
        >
          <CetakRaporPanel mode="admin" />
        </Suspense>
      </DashboardLayout>
    </ProtectedRoute>
  );
}
