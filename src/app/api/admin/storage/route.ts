import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAdmin } from "@/lib/admin";
import { auditStorage, deleteOrphans } from "@/lib/storage-audit";

export const maxDuration = 60;

/** Analyse le stockage et liste les fichiers orphelins. Ne supprime rien. */
export async function GET() {
  const { error } = await requireAdmin();
  if (error) return error;

  try {
    return NextResponse.json(await auditStorage());
  } catch (err) {
    console.error("[admin/storage] Analyse impossible :", err);
    return NextResponse.json({ error: "Analyse du stockage impossible" }, { status: 500 });
  }
}

const deleteSchema = z.object({
  urls: z.array(z.string().url()).min(1).max(5000),
});

/** Supprime les fichiers choisis, après avoir revérifié qu'ils sont toujours orphelins. */
export async function POST(request: NextRequest) {
  const { error } = await requireAdmin();
  if (error) return error;

  const parsed = deleteSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Liste de fichiers invalide" }, { status: 400 });

  try {
    return NextResponse.json(await deleteOrphans(parsed.data.urls));
  } catch (err) {
    console.error("[admin/storage] Suppression impossible :", err);
    return NextResponse.json({ error: "Suppression impossible, réessaie plus tard" }, { status: 500 });
  }
}
