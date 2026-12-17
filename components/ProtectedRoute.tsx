"use client";

import { useEffect, ReactNode } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/context/AuthContext";
import { UserRole } from "@/types";
import { Loader2 } from "lucide-react";

interface ProtectedRouteProps {
  children: ReactNode;
  allowedRoles: UserRole[];
}

export default function ProtectedRoute({
  children,
  allowedRoles,
}: ProtectedRouteProps) {
  const { user, profile, loading } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (loading) return;

    if (!user || !profile) {
      router.replace("/login");
      return;
    }

    if (!allowedRoles.includes(profile.role)) {
      // Alihkan ke dashboard sesuai role masing-masing
      router.replace(profile.role === "admin" ? "/admin" : "/guru");
    }
  }, [loading, user, profile, allowedRoles, router]);

  if (loading || !user || !profile || !allowedRoles.includes(profile.role)) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-slate-50 gap-3 text-slate-500">
        <Loader2 className="w-8 h-8 animate-spin text-blue-600" />
        <p className="text-sm font-medium">Memeriksa hak akses...</p>
      </div>
    );
  }

  return <>{children}</>;
}
