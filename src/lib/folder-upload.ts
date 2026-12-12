"use client";

/** Un fichier à importer, avec les dossiers qui le contiennent (relatifs au point d'import). */
export type PickedFile = { file: File; dirs: string[] };

/** Fichiers système à ne jamais importer. */
const IGNORED = new Set(["thumbs.db", "desktop.ini", ".ds_store"]);

function isIgnored(name: string) {
  return name.startsWith(".") || name.startsWith("~$") || IGNORED.has(name.toLowerCase());
}

/** Sélecteur de fichiers ou de dossier (<input webkitdirectory>) : le chemin est dans webkitRelativePath. */
export function pickedFromFileList(list: FileList | null): PickedFile[] {
  const result: PickedFile[] = [];
  for (const file of Array.from(list ?? [])) {
    const parts = (file.webkitRelativePath || file.name).split("/").filter(Boolean);
    const dirs = parts.slice(0, -1);
    if (isIgnored(file.name) || dirs.some(isIgnored)) continue;
    result.push({ file, dirs });
  }
  return result;
}

function readAllEntries(reader: FileSystemDirectoryReader) {
  // readEntries renvoie les entrées par lots (100 max sous Chrome) : on lit jusqu'à un lot vide
  return new Promise<FileSystemEntry[]>((resolve, reject) => {
    const all: FileSystemEntry[] = [];
    const next = () =>
      reader.readEntries((batch) => {
        if (!batch.length) return resolve(all);
        all.push(...batch);
        next();
      }, reject);
    next();
  });
}

function entryFile(entry: FileSystemFileEntry) {
  return new Promise<File>((resolve, reject) => entry.file(resolve, reject));
}

async function walk(entry: FileSystemEntry, dirs: string[], out: PickedFile[]) {
  if (isIgnored(entry.name)) return;
  if (entry.isFile) {
    out.push({ file: await entryFile(entry as FileSystemFileEntry), dirs });
    return;
  }
  if (entry.isDirectory) {
    const children = await readAllEntries((entry as FileSystemDirectoryEntry).createReader());
    for (const child of children) await walk(child, [...dirs, entry.name], out);
  }
}

/**
 * Glisser-déposer : parcourt les dossiers déposés (et leurs sous-dossiers).
 * Les entrées doivent être lues PENDANT l'événement drop : on les capture tout de suite,
 * la lecture du contenu peut ensuite être asynchrone.
 */
export function pickedFromDataTransfer(dataTransfer: DataTransfer): () => Promise<PickedFile[]> {
  const entries = Array.from(dataTransfer.items ?? [])
    .filter((item) => item.kind === "file")
    .map((item) => item.webkitGetAsEntry?.() ?? null);

  // Navigateur sans API d'entrées : fichiers seuls, sans dossiers
  if (!entries.length || entries.some((entry) => !entry)) {
    const files = pickedFromFileList(dataTransfer.files);
    return async () => files;
  }

  return async () => {
    const out: PickedFile[] = [];
    for (const entry of entries) await walk(entry!, [], out);
    return out;
  };
}
