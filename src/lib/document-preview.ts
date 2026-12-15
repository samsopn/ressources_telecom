import mammoth from "mammoth";
import { decodeText, MAX_AI_DOCUMENT_BYTES, MAX_TEXT_FILE_BYTES, readStoredFile } from "@/lib/ai-document";
import { fileExtension, getAiDocumentKind } from "@/lib/ai-document-kind";

/** Au-delà, seul le début du texte est affiché (le fichier reste téléchargeable en entier). */
export const MAX_PREVIEW_CHARS = 200_000;

export type DocumentPreview =
  | { status: "ok"; format: "html"; content: string }
  | { status: "ok"; format: "markdown" | "text"; content: string; extension: string; truncated: boolean }
  | { status: "none" }
  | { status: "too-large"; bytes: number; limit: number }
  | { status: "error"; message: string };

/** Les liens d'un document Word ne gardent que les adresses web, mail ou les ancres internes. */
function keepSafeLinks(html: string) {
  return html.replace(/href="([^"]*)"/gi, (_match, href: string) =>
    /^(https?:|mailto:|#)/i.test(href.trim()) ? `href="${href}"` : `href="#"`
  );
}

/**
 * Prépare l'aperçu d'un document Word (.docx) ou d'un fichier texte.
 * Le document est lu sur le serveur : il n'est envoyé à aucun service extérieur.
 */
export async function loadDocumentPreview(
  filePath?: string | null,
  mimeType?: string | null
): Promise<DocumentPreview> {
  if (!filePath) return { status: "none" };
  const kind = getAiDocumentKind(filePath, mimeType);
  if (kind !== "word" && kind !== "text") return { status: "none" };

  const limit = kind === "text" ? MAX_TEXT_FILE_BYTES : MAX_AI_DOCUMENT_BYTES;

  try {
    const read = await readStoredFile(filePath, limit);
    if (!read) return { status: "none" };
    if ("missing" in read) return { status: "error", message: "Fichier introuvable sur le stockage." };
    if (read.tooLarge) return { status: "too-large", bytes: read.bytes, limit };

    if (kind === "word") {
      const { value } = await mammoth.convertToHtml({ buffer: read.buffer });
      if (!value.trim()) return { status: "error", message: "Ce document Word ne contient pas de texte." };
      return { status: "ok", format: "html", content: keepSafeLinks(value) };
    }

    const text = decodeText(read.buffer);
    if (text === null) return { status: "error", message: "Ce fichier n'est pas un fichier texte." };
    const clean = text.replace(/\r\n/g, "\n");
    const truncated = clean.length > MAX_PREVIEW_CHARS;
    const extension = fileExtension(filePath);
    return {
      status: "ok",
      format: extension === "md" || extension === "markdown" ? "markdown" : "text",
      content: truncated ? clean.slice(0, MAX_PREVIEW_CHARS) : clean,
      extension,
      truncated,
    };
  } catch (error) {
    console.error("[document-preview] Lecture impossible :", error);
    return { status: "error", message: "Impossible de lire ce fichier pour l'aperçu." };
  }
}
