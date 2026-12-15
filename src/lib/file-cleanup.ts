import { unlink } from "fs/promises";
import path from "path";
import { del } from "@vercel/blob";
import { prisma } from "@/lib/prisma";
import { storagePathOf } from "@/lib/file-access";

/** Nombre d'URL envoyées à Vercel Blob par appel de suppression. */
const BLOB_DELETE_CHUNK = 100;

function isBlobUrl(filePath: string) {
  return filePath.startsWith("https://");
}

/** Fichier rangé par l'application dans « uploads/… » (Vercel Blob ou disque local). */
function isAppStoredFile(filePath: string) {
  const storagePath = storagePathOf(filePath);
  return Boolean(storagePath && storagePath.startsWith("uploads/") && !storagePath.includes(".."));
}

async function deleteLocalFile(filePath: string) {
  const uploadsRoot = path.resolve(process.cwd(), "public", "uploads");
  const target = path.resolve(process.cwd(), "public", filePath.replace(/^\/+/, ""));
  if (!target.startsWith(uploadsRoot + path.sep)) return;
  await unlink(target).catch((error: NodeJS.ErrnoException) => {
    if (error.code !== "ENOENT") throw error;
  });
}

/**
 * Supprime du stockage les fichiers qu'aucune ressource n'utilise plus.
 *
 * À appeler APRÈS avoir supprimé ou modifié les ressources en base.
 * Un fichier encore utilisé par une ressource (de n'importe quel compte) est gardé.
 * Ne lève jamais d'erreur : un échec de nettoyage ne doit pas faire échouer la suppression.
 */
export async function deleteFilesIfUnused(filePaths: Array<string | null | undefined>) {
  const candidates = [...new Set(filePaths.filter((p): p is string => Boolean(p)))].filter(isAppStoredFile);
  if (!candidates.length) return { deleted: 0 };

  try {
    const stillUsed = await prisma.resource.findMany({
      where: { filePath: { in: candidates } },
      select: { filePath: true },
    });
    const used = new Set(stillUsed.map((resource) => resource.filePath));
    const unused = candidates.filter((filePath) => !used.has(filePath));
    if (!unused.length) return { deleted: 0 };

    const blobUrls = unused.filter(isBlobUrl);
    const localFiles = unused.filter((filePath) => !isBlobUrl(filePath));
    const token = process.env.BLOB_READ_WRITE_TOKEN?.trim();

    if (blobUrls.length && token) {
      for (let i = 0; i < blobUrls.length; i += BLOB_DELETE_CHUNK) {
        await del(blobUrls.slice(i, i + BLOB_DELETE_CHUNK), { token });
      }
    }
    for (const filePath of localFiles) {
      await deleteLocalFile(filePath);
    }

    return { deleted: (token ? blobUrls.length : 0) + localFiles.length };
  } catch (error) {
    console.error("[file-cleanup] Échec de la suppression de fichiers :", error);
    return { deleted: 0 };
  }
}
