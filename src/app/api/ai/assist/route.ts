import { NextRequest, NextResponse } from "next/server";
import {
  aiAssistSchema,
  getAiDiagnostics,
  isAiConfigured,
  runAiAssist,
  type AiAttachment,
} from "@/lib/ai";
import { documentProblemNotice, loadDocumentForAi } from "@/lib/ai-document";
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
    const parsed = aiAssistSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) {
      return NextResponse.json({ error: "Requête IA invalide" }, { status: 400 });
    }

    // « Expliquer » et « Tags & catégorie » lisent le document de la ressource si possible
    let attachment: AiAttachment | undefined;
    let notice: string | undefined;
    // Le document n'est lu que s'il appartient à l'utilisateur
    if (
      parsed.data.action !== "summarize" &&
      parsed.data.filePath &&
      (await userCanAccessFile(user.id, parsed.data.filePath))
    ) {
      const loaded = await loadDocumentForAi(parsed.data.filePath, parsed.data.mimeType);
      if (loaded.status === "ok") attachment = loaded.attachment;
      else notice = documentProblemNotice(loaded, " : réponse basée sur le titre et les notes") ?? undefined;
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
