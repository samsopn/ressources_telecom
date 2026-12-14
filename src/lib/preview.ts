/** Formats que le navigateur affiche lui-même ; les autres (Word, ZIP…) se téléchargeraient dans l'iframe. */
const PREVIEWABLE_MIME_TYPES = new Set([
  "application/pdf",
  "image/png",
  "image/jpeg",
  "image/gif",
  "image/webp",
  "image/svg+xml",
  "text/plain",
  "video/mp4",
  "video/webm",
  "audio/mpeg",
]);

/** Construit une URL d'aperçu embarquable si possible */
export function getPreviewEmbedUrl(resource: {
  type: "LINK" | "FILE";
  url?: string | null;
  filePath?: string | null;
  mimeType?: string | null;
}): string | null {
  const href =
    resource.type === "LINK"
      ? resource.url
      : resource.filePath;

  // Uniquement nos fichiers (/uploads) ou des liens web
  if (!href || !(href.startsWith("/uploads/") || /^https?:\/\//i.test(href))) return null;

  // Google Drive → preview
  const driveMatch = href.match(/\/file\/d\/([^/]+)/);
  if (driveMatch) {
    return `https://drive.google.com/file/d/${driveMatch[1]}/preview`;
  }

  // Fichier : selon son type MIME (extension .pdf en repli si le type est inconnu). Lien : PDF direct.
  const canPreview =
    resource.type === "FILE"
      ? resource.mimeType
        ? PREVIEWABLE_MIME_TYPES.has(resource.mimeType.split(";")[0].trim().toLowerCase())
        : /\.pdf($|\?)/i.test(href)
      : href.toLowerCase().includes(".pdf");

  if (canPreview) {
    if (href.includes(".private.blob.vercel-storage.com")) {
      return `/api/files?url=${encodeURIComponent(href)}`;
    }
    return href;
  }
  if (resource.type === "FILE") return null;

  // YouTube
  const yt = href.match(/(?:youtu\.be\/|v=)([\w-]{11})/);
  if (yt) {
    return `https://www.youtube.com/embed/${yt[1]}`;
  }

  return null;
}
