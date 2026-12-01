import { NextRequest, NextResponse } from "next/server";
import { aiChatSchema, isAiConfigured, runAiChat, type AiAttachment } from "@/lib/ai";
import { loadPdfForAi, MAX_AI_DOCUMENT_BYTES } from "@/lib/ai-document";
import { userCanAccessFile } from "@/lib/file-access";
import { getCurrentUser, unauthorized } from "@/lib/session";

// Nouvelles tentatives + lecture éventuelle d'un PDF
export const maxDuration = 60;

export async function POST(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return unauthorized();

  if (!isAiConfigured()) {
    return NextResponse.json(
      { error: "IA non configurée. Ajoute GEMINI_API_KEY sur Vercel, puis Redeploy." },
      { status: 503 }
    );
  }

  const parsed = aiChatSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Message invalide" }, { status: 400 });
  }

  try {
    let attachment: AiAttachment | undefined;
    let notice: string | undefined;
    const resource = parsed.data.resource;

    // Le PDF n'est lu que s'il appartient à l'utilisateur
    if (resource?.filePath && (await userCanAccessFile(user.id, resource.filePath))) {
      const loaded = await loadPdfForAi(resource.filePath, resource.mimeType);
      if (loaded.status === "ok") {
        attachment = { mimeType: loaded.document.mimeType, data: loaded.document.data };
      } else if (loaded.status === "too-large") {
        notice = `PDF trop volumineux pour l'IA (max ${Math.round(
          MAX_AI_DOCUMENT_BYTES / 1024 / 1024
        )} Mo).`;
      } else if (loaded.status === "error") {
        notice = `PDF illisible (${loaded.message}).`;
      }
    }

    const result = await runAiChat(parsed.data, attachment, notice);
    return NextResponse.json(result);
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Échec IA" },
      { status: 500 }
    );
  }
}
