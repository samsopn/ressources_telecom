import { NextResponse } from "next/server";
import { getBlobDiagnostics } from "@/lib/storage";
import { forbidden, getCurrentUser, unauthorized } from "@/lib/session";

/** Diagnostic upload (admin) — ouvre /api/upload/health après deploy */
export async function GET() {
  const user = await getCurrentUser();
  if (!user) return unauthorized();
  if (user.role !== "ADMIN") return forbidden();
  return NextResponse.json(getBlobDiagnostics());
}
