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
