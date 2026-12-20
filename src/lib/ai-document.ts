import { createReadStream } from "fs";
import { readFile, stat } from "fs/promises";
import { Readable } from "stream";
import path from "path";
import mammoth from "mammoth";
import { getPrivateBlob, isPrivateBlobUrl } from "@/lib/storage";
import { aiDocumentLabel, fileExtension, getAiDocumentKind, type AiDocumentKind } from "@/lib/ai-document-kind";
import type { AiAttachment } from "@/lib/ai";

/** Limite d'envoi « inline » à Gemini (requête ≤ 20 Mo une fois encodée en base64). Vaut aussi pour les .docx. */
export const MAX_AI_DOCUMENT_BYTES = 14 * 1024 * 1024;
/** Un fichier texte plus gros n'est presque jamais du texte utile (export, log géant…). */
export const MAX_TEXT_FILE_BYTES = 2 * 1024 * 1024;
/** Texte transmis à l'IA (≈ 30 000 tokens) : au-delà, seul le début est envoyé. */
export const MAX_AI_TEXT_CHARS = 120_000;

export type AiDocumentResult =
  | { status: "ok"; kind: AiDocumentKind; attachment: AiAttachment }
  | { status: "none" }
  | { status: "too-large"; kind: AiDocumentKind; bytes: number; limit: number }
  | { status: "unsupported"; message: string }
  | { status: "error"; kind: AiDocumentKind; message: string };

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

type ReadResult = { tooLarge: true; bytes: number } | { tooLarge: false; buffer: Buffer; bytes: number };

async function streamToBuffer(stream: ReadableStream<Uint8Array>, limit: number): Promise<ReadResult> {
  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > limit) {
      await reader.cancel();
      return { tooLarge: true, bytes: total };
    }
    chunks.push(value);
  }
  return { tooLarge: false, buffer: Buffer.concat(chunks), bytes: total };
}

/** Chemin disque d'un fichier « /uploads/… », ou null s'il sortirait du dossier uploads (../). */
function localUploadPath(filePath: string) {
  const uploadsDir = path.join(process.cwd(), "public", "uploads");
  const relative = decodeURIComponent(filePath).replace(/^\/uploads\//, "");
  const fullPath = path.resolve(uploadsDir, relative);
  return fullPath.startsWith(uploadsDir + path.sep) ? fullPath : null;
}

/**
 * Ouvre un fichier de nos stockages en flux, sans le charger en mémoire.
 * Null si le fichier n'est pas à nous ou n'existe plus.
 */
export async function openStoredFileStream(filePath: string): Promise<ReadableStream<Uint8Array> | null> {
  const kind = classify(filePath);
  if (!kind) return null;

  if (kind === "local") {
    const fullPath = localUploadPath(filePath);
    if (!fullPath) return null;
    const info = await stat(fullPath).catch(() => null);
    if (!info?.isFile()) return null;
    return Readable.toWeb(createReadStream(fullPath)) as ReadableStream<Uint8Array>;
  }

  if (kind === "blob-private") {
    const blob = await getPrivateBlob(filePath);
    return blob && blob.statusCode === 200 && blob.stream ? blob.stream : null;
  }

  const response = await fetch(filePath);
  if (!response.ok || !response.body) {
    await response.body?.cancel();
    return null;
  }
  return response.body;
}

/** Lit un fichier de nos stockages, sans dépasser `limit` octets. Null si le fichier n'est pas à nous. */
export async function readStoredFile(filePath: string, limit: number): Promise<ReadResult | { missing: true } | null> {
  const kind = classify(filePath);
  if (!kind) return null;

  if (kind === "local") {
    const fullPath = localUploadPath(filePath);
    if (!fullPath) return null;
    const info = await stat(fullPath);
    if (info.size > limit) return { tooLarge: true, bytes: info.size };
    const buffer = await readFile(fullPath);
    return { tooLarge: false, buffer, bytes: buffer.byteLength };
  }

  if (kind === "blob-private") {
    const blob = await getPrivateBlob(filePath);
    if (!blob || blob.statusCode !== 200 || !blob.stream) return { missing: true };
    return streamToBuffer(blob.stream, limit);
  }

  const response = await fetch(filePath);
  if (!response.ok || !response.body) return { missing: true };
  const announced = Number(response.headers.get("content-length") ?? 0);
  if (announced > limit) {
    await response.body.cancel();
    return { tooLarge: true, bytes: announced };
  }
  return streamToBuffer(response.body, limit);
}

/** Texte d'un fichier : UTF-8, sinon Windows-1252 (configs et exports Windows). Null si c'est du binaire. */
export function decodeText(buffer: Buffer): string | null {
  if (buffer.subarray(0, 8192).includes(0)) return null;
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(buffer).replace(/^﻿/, "");
  } catch {
    return new TextDecoder("windows-1252").decode(buffer);
  }
}

function textAttachment(kind: AiDocumentKind, text: string): AiDocumentResult {
  const clean = text.replace(/\r\n/g, "\n").replace(/\n{4,}/g, "\n\n\n").trim();
  if (!clean) return { status: "error", kind, message: "aucun texte trouvé dans le fichier" };
  const truncated = clean.length > MAX_AI_TEXT_CHARS;
  return {
    status: "ok",
    kind,
    attachment: {
      kind: "text",
      label: aiDocumentLabel(kind),
      text: truncated ? clean.slice(0, MAX_AI_TEXT_CHARS) : clean,
      truncated,
    },
  };
}

/** Récupère le document d'une ressource (PDF, Word .docx ou texte) pour l'envoyer à l'IA. */
export async function loadDocumentForAi(
  filePath?: string | null,
  mimeType?: string | null
): Promise<AiDocumentResult> {
  if (!filePath) return { status: "none" };
  if (fileExtension(filePath) === "doc") {
    return {
      status: "unsupported",
      message: "Format Word 97-2003 (.doc) non lu par l'IA : enregistre-le en .docx puis réimporte-le.",
    };
  }
  const kind = getAiDocumentKind(filePath, mimeType);
  if (!kind) return { status: "none" };

  const limit = kind === "text" ? MAX_TEXT_FILE_BYTES : MAX_AI_DOCUMENT_BYTES;

  try {
    const read = await readStoredFile(filePath, limit);
    if (!read) return { status: "none" };
    if ("missing" in read) return { status: "error", kind, message: "fichier introuvable sur le stockage" };
    if (read.tooLarge) return { status: "too-large", kind, bytes: read.bytes, limit };

    if (kind === "pdf") {
      return {
        status: "ok",
        kind,
        attachment: { kind: "pdf", mimeType: "application/pdf", data: read.buffer.toString("base64") },
      };
    }

    if (kind === "word") {
      const { value } = await mammoth.extractRawText({ buffer: read.buffer });
      return textAttachment(kind, value);
    }

    const text = decodeText(read.buffer);
    if (text === null) return { status: "error", kind, message: "ce n'est pas un fichier texte" };
    return textAttachment(kind, text);
  } catch (error) {
    return {
      status: "error",
      kind,
      message: error instanceof Error ? error.message : "lecture impossible",
    };
  }
}

/**
 * Message à afficher quand le document n'a pas pu être lu (null s'il n'y a rien à signaler).
 * `fallback` décrit sur quoi l'IA s'appuie à la place.
 */
export function documentProblemNotice(result: AiDocumentResult, fallback: string): string | null {
  if (result.status === "too-large") {
    const max = Math.round(result.limit / 1024 / 1024);
    return `${capitalize(aiDocumentLabel(result.kind))} est trop volumineux pour l'IA (max ${max} Mo)${fallback}.`;
  }
  if (result.status === "error") {
    return `${capitalize(aiDocumentLabel(result.kind))} est illisible (${result.message})${fallback}.`;
  }
  if (result.status === "unsupported") return result.message;
  return null;
}

function capitalize(text: string) {
  return text.charAt(0).toUpperCase() + text.slice(1);
}
