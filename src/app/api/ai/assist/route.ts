import { NextRequest, NextResponse } from "next/server";
import {
  aiAssistSchema,
  getAiDiagnostics,
  isAiConfigured,
  runAiAssist,
  type AiAttachment,
} from "@/lib/ai";
import { loadPdfForAi, MAX_AI_DOCUMENT_BYTES } from "@/lib/ai-document";
import { userCanAccessFile } from "@/lib/file-access";
import { getCurrentUser, unauthorized } from "@/lib/session";

// Laisse le temps aux nouvelles tentatives / au modèle de secours
export const maxDuration = 60;

export async function GET() {
  const user = await getCurrentUser();
  if (!user) return unauthorized();

  return NextResponse.json(getAiDiagnostics());
}

export async function POST(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return unauthorized();

  if (!isAiConfigured()) {
    return NextResponse.json(
      {
        error:
          "IA non configurée. Ajoute GEMINI_API_KEY (gratuit) ou OPENAI_API_KEY sur Vercel, puis Redeploy.",
        diagnostics: getAiDiagnostics(),
      },
      { status: 503 }
    );
  }

  try {
    const body = await request.json();
    const parsed = aiAssistSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Requête IA invalide" }, { status: 400 });
    }

    // « Expliquer » et « Tags & catégorie » lisent le PDF de la ressource si possible
    let attachment: AiAttachment | undefined;
    let notice: string | undefined;
    // Le PDF n'est lu que s'il appartient à l'utilisateur
    if (
      parsed.data.action !== "summarize" &&
      parsed.data.filePath &&
      (await userCanAccessFile(user.id, parsed.data.filePath))
    ) {
      const loaded = await loadPdfForAi(parsed.data.filePath, parsed.data.mimeType);
      if (loaded.status === "ok") {
        attachment = { mimeType: loaded.document.mimeType, data: loaded.document.data };
      } else if (loaded.status === "too-large") {
        notice = `PDF trop volumineux pour l'IA (max ${Math.round(
          MAX_AI_DOCUMENT_BYTES / 1024 / 1024
        )} Mo) : réponse basée sur le titre et les notes.`;
      } else if (loaded.status === "error") {
        notice = `PDF illisible (${loaded.message}) : réponse basée sur le titre et les notes.`;
      }
    }

    const result = await runAiAssist(parsed.data, attachment, notice);
    return NextResponse.json(result);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Échec IA";
    return NextResponse.json(
      { error: message, diagnostics: getAiDiagnostics() },
      { status: 500 }
    );
  }
}
