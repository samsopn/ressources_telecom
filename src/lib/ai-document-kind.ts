/**
 * Types de documents que l'IA sait lire (utilisable côté navigateur comme côté serveur).
 * - pdf  : envoyé tel quel à Gemini
 * - word : .docx, texte extrait sur le serveur
 * - text : fichiers texte (notes, configs, scripts…), lus tels quels
 */
export type AiDocumentKind = "pdf" | "word" | "text";

const WORD_MIME = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

const TEXT_MIME = new Set([
  "application/json",
  "application/xml",
  "application/x-yaml",
  "application/yaml",
  "application/x-sh",
  "application/javascript",
  "application/sql",
]);

const TEXT_EXTENSIONS = new Set([
  "txt", "md", "markdown", "csv", "tsv", "log",
  "cfg", "conf", "config", "ini", "properties", "env",
  "json", "xml", "yaml", "yml", "toml",
  "sh", "bash", "ps1", "bat", "py", "js", "ts", "c", "h", "cpp", "java", "go", "rs", "sql",
  "html", "htm", "css",
]);

/** Extension du fichier (« docx », « cfg »…) d'après son chemin ou son URL. */
export function fileExtension(filePath?: string | null) {
  if (!filePath) return "";
  let pathname = filePath;
  try {
    pathname = new URL(filePath).pathname;
  } catch {
    pathname = filePath.split(/[?#]/)[0];
  }
  const name = pathname.split("/").pop() ?? "";
  const dot = name.lastIndexOf(".");
  return dot > 0 ? name.slice(dot + 1).toLowerCase() : "";
}

export function getAiDocumentKind(filePath?: string | null, mimeType?: string | null): AiDocumentKind | null {
  if (!filePath) return null;
  const mime = (mimeType ?? "").split(";")[0].trim().toLowerCase();
  const ext = fileExtension(filePath);

  if (mime === "application/pdf" || ext === "pdf") return "pdf";
  if (mime === WORD_MIME || ext === "docx") return "word";
  if (mime.startsWith("text/") || TEXT_MIME.has(mime) || TEXT_EXTENSIONS.has(ext)) return "text";
  return null;
}

/** « le PDF », « le document Word »… pour les messages affichés. */
export function aiDocumentLabel(kind: AiDocumentKind) {
  return kind === "pdf" ? "le PDF" : kind === "word" ? "le document Word" : "le fichier texte";
}
