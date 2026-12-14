import { clsx, type ClassValue } from "clsx"
import { twMerge } from "tailwind-merge"

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

/** URL ouvrable pour un fichier (proxy si Blob privé). */
export function getResourceOpenHref(resource: {
  type: "LINK" | "FILE";
  url?: string | null;
  filePath?: string | null;
}) {
  if (resource.type === "LINK") {
    // Défense en profondeur : jamais de lien javascript:/data: ouvrable
    return resource.url && /^https?:\/\//i.test(resource.url) ? resource.url : "#";
  }

  const filePath = resource.filePath;
  if (!filePath) return "#";

  if (filePath.includes(".private.blob.vercel-storage.com")) {
    return `/api/files?url=${encodeURIComponent(filePath)}`;
  }

  return filePath;
}

/** URL qui télécharge le fichier au lieu de l'ouvrir ; null si la ressource n'a pas de fichier. */
export function getResourceDownloadHref(resource: {
  type: "LINK" | "FILE";
  url?: string | null;
  filePath?: string | null;
}) {
  if (resource.type !== "FILE" || !resource.filePath) return null;

  const href = getResourceOpenHref(resource);
  // Blob public (autre domaine) : l'attribut « download » y est ignoré, c'est ?download=1 qui force le téléchargement
  if (/^https:\/\//i.test(href)) return `${href}${href.includes("?") ? "&" : "?"}download=1`;
  return href;
}
