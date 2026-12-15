import { NextRequest, NextResponse } from "next/server";
import { aiChatSchema, isAiConfigured, runAiChat, type AiAttachment } from "@/lib/ai";
import { documentProblemNotice, loadDocumentForAi } from "@/lib/ai-document";
import { userCanAccessFile } from "@/lib/file-access";
import { getCurrentUser, unauthorized } from "@/lib/session";

// Nouvelles tentatives + lecture éventuelle du document (PDF, Word, texte)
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

    // Le document n'est lu que s'il appartient à l'utilisateur
    if (resource?.filePath && (await userCanAccessFile(user.id, resource.filePath))) {
      const loaded = await loadDocumentForAi(resource.filePath, resource.mimeType);
      if (loaded.status === "ok") attachment = loaded.attachment;
      else notice = documentProblemNotice(loaded, "") ?? undefined;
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
