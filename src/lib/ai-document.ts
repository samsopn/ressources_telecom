import { readFile, stat } from "fs/promises";
import path from "path";
import { getPrivateBlob, isPrivateBlobUrl } from "@/lib/storage";

/** Limite d'envoi « inline » à Gemini (requête ≤ 20 Mo une fois encodée en base64). */
export const MAX_AI_DOCUMENT_BYTES = 14 * 1024 * 1024;

export type AiDocument = { mimeType: "application/pdf"; data: string; bytes: number };

export type AiDocumentResult =
  | { status: "ok"; document: AiDocument }
  | { status: "none" }
  | { status: "too-large"; bytes: number }
  | { status: "error"; message: string };

export function isPdf(filePath?: string | null, mimeType?: string | null) {
  return mimeType === "application/pdf" || /\.pdf($|\?)/i.test(filePath ?? "");
}

/**
 * N'accepte que nos propres fichiers : Vercel Blob (https) ou /uploads local.
 * Empêche le serveur d'aller chercher des URL arbitraires (SSRF).
 */
function classify(filePath: string): "blob-private" | "blob-public" | "local" | null {
  if (filePath.startsWith("/uploads/")) return "local";
  try {
    const url = new URL(filePath);
    if (url.protocol !== "https:") return null;
    if (!url.hostname.endsWith(".blob.vercel-storage.com")) return null;
    return isPrivateBlobUrl(filePath) ? "blob-private" : "blob-public";
  } catch {
    return null;
  }
}

async function streamToBuffer(stream: ReadableStream<Uint8Array>, limit: number) {
  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > limit) {
      await reader.cancel();
      return { tooLarge: true as const, bytes: total };
    }
    chunks.push(value);
  }
  return { tooLarge: false as const, buffer: Buffer.concat(chunks), bytes: total };
}

/** Récupère le PDF d'une ressource pour l'envoyer à l'IA. */
export async function loadPdfForAi(
  filePath?: string | null,
  mimeType?: string | null
): Promise<AiDocumentResult> {
  if (!filePath || !isPdf(filePath, mimeType)) return { status: "none" };

  const kind = classify(filePath);
  if (!kind) return { status: "none" };

  try {
    let result: Awaited<ReturnType<typeof streamToBuffer>>;

    if (kind === "local") {
      const uploadsDir = path.join(process.cwd(), "public", "uploads");
      const relative = decodeURIComponent(filePath).replace(/^\/uploads\//, "");
      const fullPath = path.resolve(uploadsDir, relative);
      // Empêche toute sortie du dossier uploads (../)
      if (!fullPath.startsWith(uploadsDir + path.sep)) return { status: "none" };
      const info = await stat(fullPath);
      if (info.size > MAX_AI_DOCUMENT_BYTES) return { status: "too-large", bytes: info.size };
      const buffer = await readFile(fullPath);
      result = { tooLarge: false, buffer, bytes: buffer.byteLength };
    } else if (kind === "blob-private") {
      const blob = await getPrivateBlob(filePath);
      if (!blob || blob.statusCode !== 200 || !blob.stream) {
        return { status: "error", message: "PDF introuvable sur le stockage" };
      }
      result = await streamToBuffer(blob.stream, MAX_AI_DOCUMENT_BYTES);
    } else {
      const response = await fetch(filePath);
      if (!response.ok || !response.body) {
        return { status: "error", message: "PDF introuvable sur le stockage" };
      }
      const announced = Number(response.headers.get("content-length") ?? 0);
      if (announced > MAX_AI_DOCUMENT_BYTES) {
        await response.body.cancel();
        return { status: "too-large", bytes: announced };
      }
      result = await streamToBuffer(response.body, MAX_AI_DOCUMENT_BYTES);
    }

    if (result.tooLarge) return { status: "too-large", bytes: result.bytes };

    return {
      status: "ok",
      document: {
        mimeType: "application/pdf",
        data: result.buffer.toString("base64"),
        bytes: result.bytes,
      },
    };
  } catch (error) {
    return {
      status: "error",
      message: error instanceof Error ? error.message : "Lecture du PDF impossible",
    };
  }
}
