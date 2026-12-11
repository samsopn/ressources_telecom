import { prisma } from "@/lib/prisma";

/** Ids du dossier et de tous ses sous-dossiers, parmi les dossiers de l'utilisateur. Protégé contre les cycles. */
export async function getDescendantFolderIds(userId: string, rootId: string) {
  const all = await prisma.category.findMany({
    where: { userId },
    select: { id: true, parentId: true },
  });

  const childrenOf = new Map<string, string[]>();
  for (const folder of all) {
    if (!folder.parentId) continue;
    const list = childrenOf.get(folder.parentId) ?? [];
    list.push(folder.id);
    childrenOf.set(folder.parentId, list);
  }

  const result: string[] = [];
  const stack = [rootId];
  const seen = new Set<string>();
  while (stack.length) {
    const id = stack.pop()!;
    if (seen.has(id)) continue;
    seen.add(id);
    result.push(id);
    stack.push(...(childrenOf.get(id) ?? []));
  }
  return result;
}

export async function findOwnedFolder(userId: string, id: string) {
  return prisma.category.findFirst({ where: { id, userId }, select: { id: true } });
}

/**
 * Vérifie qu'on peut ranger le dossier `folderId` dans `parentId`.
 * Renvoie un message d'erreur, ou null si le déplacement est valide.
 */
export async function checkFolderParent(userId: string, folderId: string, parentId: string) {
  if (!(await findOwnedFolder(userId, parentId))) return "Dossier cible introuvable";
  const descendants = await getDescendantFolderIds(userId, folderId);
  if (descendants.includes(parentId)) {
    return "Impossible de déplacer un dossier dans lui-même ou un sous-dossier.";
  }
  return null;
}
