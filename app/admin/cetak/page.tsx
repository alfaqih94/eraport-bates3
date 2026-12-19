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
            <div className="bg-white rounded-2xl border border-slate-200 p-16 flex items-center justify-center gap-2 text-slate-500 text-sm">
              <Loader2 className="w-5 h-5 animate-spin text-blue-600" />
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
