import { prisma } from "@/lib/prisma";

/** Dossier de stockage propre à chaque utilisateur (Vercel Blob et disque local). */
export function userUploadPrefix(userId: string) {
  return `uploads/${userId}/`;
}

/** Chemin de stockage d'un fichier (« uploads/… ») s'il vient de nos stockages, sinon null. */
export function storagePathOf(filePath: string): string | null {
  if (filePath.startsWith("/uploads/")) return filePath.slice(1);
  try {
    const url = new URL(filePath);
    if (url.protocol !== "https:" || !url.hostname.endsWith(".blob.vercel-storage.com")) return null;
    return decodeURIComponent(url.pathname).replace(/^\/+/, "");
  } catch {
    return null;
  }
}

/** Fichier rangé dans l'espace de l'utilisateur (tout nouvel upload l'est). */
export function isInUserSpace(userId: string, filePath: string) {
  const storagePath = storagePathOf(filePath);
  return Boolean(storagePath && storagePath.startsWith(userUploadPrefix(userId)) && !storagePath.includes(".."));
}

function isPublicBlobUrl(filePath: string) {
  try {
    const url = new URL(filePath);
    return url.protocol === "https:" && url.hostname.endsWith(".public.blob.vercel-storage.com");
  } catch {
    return false;
  }
}

/**
 * L'utilisateur peut-il lire ce fichier ?
 * Oui s'il est dans son espace, ou si l'une de SES ressources pointe dessus
 * (fichiers envoyés avant la création des comptes).
 */
export async function userCanAccessFile(userId: string, filePath: string) {
  if (!filePath) return false;
  if (isInUserSpace(userId, filePath)) return true;
  const owned = await prisma.resource.findFirst({
    where: { userId, filePath },
    select: { id: true },
  });
  return Boolean(owned);
}

/**
 * Peut-on rattacher ce fichier à une nouvelle ressource de l'utilisateur ?
 * Empêche de « s'approprier » le fichier privé d'un autre compte en créant une ressource qui pointe dessus.
 * Les blobs publics sont de toute façon lisibles par leur URL : pas d'élévation d'accès.
 */
export async function canAttachFile(userId: string, filePath: string) {
  if (isInUserSpace(userId, filePath) || isPublicBlobUrl(filePath)) return true;
  return userCanAccessFile(userId, filePath);
}
