import { NextRequest, NextResponse } from "next/server";
import { getAdminAuth, getAdminDb } from "@/lib/firebase-admin";

export const runtime = "nodejs";

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

interface UpdateUserBody {
  targetUid?: unknown;
  nama?: unknown;
  nip?: unknown;
  role?: unknown;
  aktif?: unknown;
  newEmail?: unknown;
  newPassword?: unknown;
}

export async function POST(req: NextRequest) {
  try {
    // 1. Verifikasi Bearer Token dari client
    const authHeader = req.headers.get("authorization") || "";
    if (!authHeader.startsWith("Bearer ")) {
      return NextResponse.json(
        { error: "Token autentikasi tidak ditemukan. Silakan login ulang." },
        { status: 401 },
      );
    }

    const idToken = authHeader.slice(7).trim();
    if (!idToken) {
      return NextResponse.json(
        { error: "Token autentikasi kosong." },
        { status: 401 },
      );
    }

    const adminAuth = getAdminAuth();
    const adminDb = getAdminDb();

    let decoded;
    try {
      decoded = await adminAuth.verifyIdToken(idToken);
    } catch {
      return NextResponse.json(
        {
          error:
            "Sesi login tidak valid atau telah kedaluwarsa. Silakan login ulang.",
        },
        { status: 401 },
      );
    }

    // 2. Pastikan pengirim benar-benar Admin aktif di Firestore
    const requesterSnap = await adminDb
      .collection("users")
      .doc(decoded.uid)
      .get();

    if (!requesterSnap.exists) {
      return NextResponse.json(
        { error: "Profil administrator tidak ditemukan." },
        { status: 403 },
      );
    }

    const requesterData = requesterSnap.data();
    if (requesterData?.role !== "admin" || requesterData?.aktif === false) {
      return NextResponse.json(
        {
          error:
            "Akses ditolak. Hanya Administrator aktif yang boleh mengubah akun pengguna.",
        },
        { status: 403 },
      );
    }

    // 3. Validasi payload
    let body: UpdateUserBody;
    try {
      body = await req.json();
    } catch {
      return NextResponse.json(
        { error: "Format permintaan tidak valid." },
        { status: 400 },
      );
    }

    const targetUid =
      typeof body.targetUid === "string" ? body.targetUid.trim() : "";
    if (!targetUid) {
      return NextResponse.json(
        { error: "UID pengguna target wajib disertakan." },
        { status: 400 },
      );
    }

    const targetRef = adminDb.collection("users").doc(targetUid);
    const targetSnap = await targetRef.get();
    if (!targetSnap.exists) {
      return NextResponse.json(
        { error: "Data pengguna tidak ditemukan di database." },
        { status: 404 },
      );
    }

    const isSelf = targetUid === decoded.uid;

    // Kumpulkan perubahan untuk Firebase Authentication
    const authUpdates: { email?: string; password?: string } = {};

    if (typeof body.newEmail === "string" && body.newEmail.trim() !== "") {
      const normalizedEmail = body.newEmail.trim().toLowerCase();
      if (!EMAIL_REGEX.test(normalizedEmail)) {
        return NextResponse.json(
          { error: "Format alamat email baru tidak valid." },
          { status: 400 },
        );
      }
      authUpdates.email = normalizedEmail;
    }

    if (typeof body.newPassword === "string" && body.newPassword.length > 0) {
      if (body.newPassword.length < 6) {
        return NextResponse.json(
          { error: "Kata sandi baru minimal 6 karakter." },
          { status: 400 },
        );
      }
      if (body.newPassword.length > 128) {
        return NextResponse.json(
          { error: "Kata sandi terlalu panjang (maksimal 128 karakter)." },
          { status: 400 },
        );
      }
      authUpdates.password = body.newPassword;
    }

    // Kumpulkan perubahan untuk Firestore
    const firestoreUpdates: Record<string, string | boolean> = {};

    if (typeof body.nama === "string") {
      const cleanNama = body.nama.trim();
      if (!cleanNama) {
        return NextResponse.json(
          { error: "Nama lengkap wajib diisi." },
          { status: 400 },
        );
      }
      firestoreUpdates.nama = cleanNama;
    }

    if (typeof body.nip === "string") {
      firestoreUpdates.nip = body.nip.trim();
    }

    if (body.role === "admin" || body.role === "guru") {
      firestoreUpdates.role = isSelf ? "admin" : body.role;
    }

    if (typeof body.aktif === "boolean") {
      firestoreUpdates.aktif = isSelf ? true : body.aktif;
    }

    if (authUpdates.email) {
      firestoreUpdates.email = authUpdates.email;
    }

    // 4. Perbarui Firebase Authentication terlebih dahulu (bila email/password diubah)
    if (Object.keys(authUpdates).length > 0) {
      await adminAuth.updateUser(targetUid, authUpdates);
    }

    // 5. Sinkronkan ke Firestore
    if (Object.keys(firestoreUpdates).length > 0) {
      await targetRef.update(firestoreUpdates);
    }

    const emailUpdated = Boolean(authUpdates.email);
    const passwordUpdated = Boolean(authUpdates.password);

    const changedParts: string[] = [];
    if (emailUpdated) changedParts.push("email");
    if (passwordUpdated) changedParts.push("kata sandi");

    const summaryText =
      changedParts.length > 0
        ? `Data profil beserta ${changedParts.join(" dan ")} berhasil diperbarui.`
        : "Data profil berhasil diperbarui.";

    return NextResponse.json({
      ok: true,
      isSelf,
      emailUpdated,
      passwordUpdated,
      message:
        isSelf && changedParts.length > 0
          ? `${summaryText} Jika sesi berakhir, silakan login ulang dengan kredensial baru.`
          : summaryText,
    });
  } catch (err: unknown) {
    console.error("Error update user:", err);

    const code =
      typeof err === "object" && err !== null && "code" in err
        ? String((err as { code: unknown }).code)
        : "";

    if (code === "auth/email-already-exists") {
      return NextResponse.json(
        {
          error:
            "Alamat email baru tersebut sudah digunakan oleh akun lain di Firebase Authentication.",
        },
        { status: 409 },
      );
    }

    if (code === "auth/invalid-email") {
      return NextResponse.json(
        { error: "Format alamat email tidak diterima oleh Firebase." },
        { status: 400 },
      );
    }

    if (code === "auth/user-not-found") {
      return NextResponse.json(
        { error: "Akun tidak ditemukan di Firebase Authentication." },
        { status: 404 },
      );
    }

    if (code === "auth/invalid-password") {
      return NextResponse.json(
        {
          error:
            "Format kata sandi tidak diterima oleh Firebase (minimal 6 karakter).",
        },
        { status: 400 },
      );
    }

    const message =
      err instanceof Error
        ? err.message
        : "Terjadi kesalahan saat memperbarui data akun.";

    return NextResponse.json({ error: message }, { status: 500 });
  }
}
