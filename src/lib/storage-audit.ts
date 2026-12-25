import { del, list } from "@vercel/blob";
import { prisma } from "@/lib/prisma";
import { Prisma } from "@/generated/prisma/client";
import { parseResourceLinks } from "@/lib/resource-links";
import { storagePathOf } from "@/lib/file-access";

/** Un fichier envoyé il y a moins de 24 h peut appartenir à un formulaire pas encore enregistré. */
export const ORPHAN_MIN_AGE_MS = 24 * 60 * 60 * 1000;
/** Garde-fou : nombre maximal de fichiers examinés en une analyse. */
const MAX_SCANNED = 10_000;
const BLOB_DELETE_CHUNK = 100;
const BLOB_URL_PATTERN = /https:\/\/[a-z0-9.-]+\.blob\.vercel-storage\.com\/[^\s)"'<>\]]+/gi;

export type OrphanFile = {
  url: string;
  pathname: string;
  size: number;
  uploadedAt: string;
  ownerEmail: string | null;
};

export type StorageAudit = {
  configured: boolean;
  scanned: number;
  truncated: boolean;
  usedCount: number;
  recentSkipped: number;
  orphans: OrphanFile[];
  orphanBytes: number;
};

function getToken() {
  return process.env.BLOB_READ_WRITE_TOKEN?.trim() || undefined;
}

function safeDecode(value: string) {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

/**
 * Tout ce qui désigne un fichier encore utilisé : fichiers des ressources, liens
 * vers le stockage, et liens collés dans les notes ou descriptions.
 * En cas de doute, un fichier est considéré comme utilisé.
 */
async function collectUsedReferences() {
  const used = new Set<string>();
  const add = (value: string | null | undefined) => {
    if (!value) return;
    used.add(value);
    const storagePath = storagePathOf(value);
    if (storagePath) {
      used.add(storagePath);
      used.add(safeDecode(storagePath));
    }
  };

  const withFiles = await prisma.resource.findMany({
    where: { OR: [{ filePath: { not: null } }, { url: { contains: "blob.vercel-storage.com" } }] },
    select: { filePath: true, url: true },
  });
  for (const resource of withFiles) {
    add(resource.filePath);
    add(resource.url);
  }

  const withExtraLinks = await prisma.resource.findMany({
    where: { links: { not: Prisma.AnyNull } },
    select: { links: true },
  });
  for (const resource of withExtraLinks) {
    for (const link of parseResourceLinks(resource.links)) add(link.url);
  }

  const withLinksInText = await prisma.resource.findMany({
    where: {
      OR: [
        { notes: { contains: "blob.vercel-storage.com" } },
        { description: { contains: "blob.vercel-storage.com" } },
      ],
    },
    select: { notes: true, description: true },
  });
  for (const resource of withLinksInText) {
    for (const text of [resource.notes, resource.description]) {
      for (const match of text?.match(BLOB_URL_PATTERN) ?? []) add(match);
    }
  }

  return used;
}

function isUsed(used: Set<string>, blob: { url: string; pathname: string }) {
  if (used.has(blob.url) || used.has(blob.pathname) || used.has(safeDecode(blob.pathname))) return true;
  const storagePath = storagePathOf(blob.url);
  return Boolean(storagePath && (used.has(storagePath) || used.has(safeDecode(storagePath))));
}

/** Liste les fichiers du stockage qu'aucune ressource n'utilise. Ne supprime rien. */
export async function auditStorage(now = Date.now()): Promise<StorageAudit> {
  const token = getToken();
  const empty: StorageAudit = {
    configured: false,
    scanned: 0,
    truncated: false,
    usedCount: 0,
    recentSkipped: 0,
    orphans: [],
    orphanBytes: 0,
  };
  if (!token) return empty;

  const used = await collectUsedReferences();
  const users = await prisma.user.findMany({ select: { id: true, email: true } });
  const emailById = new Map(users.map((user) => [user.id, user.email]));

  const audit: StorageAudit = { ...empty, configured: true };
  let cursor: string | undefined;
  do {
    const page = await list({ prefix: "uploads/", limit: 1000, cursor, token });
    for (const blob of page.blobs) {
      audit.scanned++;
      if (isUsed(used, blob)) {
        audit.usedCount++;
        continue;
      }
      if (now - new Date(blob.uploadedAt).getTime() < ORPHAN_MIN_AGE_MS) {
        audit.recentSkipped++;
        continue;
      }
      const ownerId = blob.pathname.split("/")[1] ?? "";
      audit.orphans.push({
        url: blob.url,
        pathname: blob.pathname,
        size: blob.size,
        uploadedAt: new Date(blob.uploadedAt).toISOString(),
        ownerEmail: emailById.get(ownerId) ?? null,
      });
      audit.orphanBytes += blob.size;
    }
    cursor = page.hasMore ? page.cursor : undefined;
    if (audit.scanned >= MAX_SCANNED && cursor) {
      audit.truncated = true;
      break;
    }
  } while (cursor);

  audit.orphans.sort((a, b) => b.size - a.size);
  return audit;
}

/**
 * Supprime les fichiers demandés, mais seulement ceux qu'une nouvelle analyse
 * confirme encore orphelins à cet instant.
 */
export async function deleteOrphans(requestedUrls: string[]) {
  const token = getToken();
  if (!token) return { deleted: 0, freedBytes: 0, skipped: requestedUrls.length };

  const audit = await auditStorage();
  const orphanByUrl = new Map(audit.orphans.map((orphan) => [orphan.url, orphan]));
  const toDelete = [...new Set(requestedUrls)].filter((url) => orphanByUrl.has(url));

  for (let i = 0; i < toDelete.length; i += BLOB_DELETE_CHUNK) {
    await del(toDelete.slice(i, i + BLOB_DELETE_CHUNK), { token });
  }

  const freedBytes = toDelete.reduce((sum, url) => sum + (orphanByUrl.get(url)?.size ?? 0), 0);
  return { deleted: toDelete.length, freedBytes, skipped: requestedUrls.length - toDelete.length };
}
