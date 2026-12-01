/** Les « dossiers » de l'explorateur sont les catégories (hiérarchie via parentId). */
export type FolderFlat = {
  id: string;
  name: string;
  parentId: string | null;
  icon: string | null;
  color: string | null;
  updatedAt: string;
  _count: { resources: number; children: number };
};

export type FolderIndex = {
  byId: Map<string, FolderFlat>;
  childrenOf: Map<string | null, FolderFlat[]>;
};

export function buildFolderIndex(folders: FolderFlat[]): FolderIndex {
  const byId = new Map<string, FolderFlat>();
  const childrenOf = new Map<string | null, FolderFlat[]>();

  for (const folder of folders) byId.set(folder.id, folder);

  for (const folder of folders) {
    // Un parent inexistant est traité comme la racine
    const parentKey = folder.parentId && byId.has(folder.parentId) ? folder.parentId : null;
    const list = childrenOf.get(parentKey) ?? [];
    list.push(folder);
    childrenOf.set(parentKey, list);
  }

  for (const list of childrenOf.values()) {
    list.sort((a, b) => a.name.localeCompare(b.name, "fr", { sensitivity: "base" }));
  }

  return { byId, childrenOf };
}

/** Chemin racine → dossier (inclus). Protégé contre les cycles. */
export function getFolderPath(index: FolderIndex, folderId: string | null): FolderFlat[] {
  const path: FolderFlat[] = [];
  const seen = new Set<string>();
  let current = folderId ? index.byId.get(folderId) : undefined;

  while (current && !seen.has(current.id)) {
    seen.add(current.id);
    path.unshift(current);
    current = current.parentId ? index.byId.get(current.parentId) : undefined;
  }

  return path;
}

/** Ids du dossier et de tous ses descendants. */
export function getDescendantIds(index: FolderIndex, folderId: string): string[] {
  const result: string[] = [];
  const stack = [folderId];
  const seen = new Set<string>();

  while (stack.length) {
    const id = stack.pop()!;
    if (seen.has(id)) continue;
    seen.add(id);
    result.push(id);
    for (const child of index.childrenOf.get(id) ?? []) stack.push(child.id);
  }

  return result;
}

/** Nom unique parmi des frères : « Nouveau dossier », « Nouveau dossier (2) »… */
export function uniqueSiblingName(base: string, siblings: { name: string }[]) {
  const taken = new Set(siblings.map((s) => s.name.toLowerCase()));
  if (!taken.has(base.toLowerCase())) return base;
  let n = 2;
  while (taken.has(`${base} (${n})`.toLowerCase())) n += 1;
  return `${base} (${n})`;
}

export async function fetchFolders(): Promise<FolderFlat[]> {
  const response = await fetch("/api/folders");
  if (!response.ok) throw new Error("Impossible de charger les dossiers");
  return response.json();
}
