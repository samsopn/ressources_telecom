import type { LucideIcon } from "lucide-react";
import {
  File,
  FileArchive,
  FileCode,
  FileImage,
  FileSpreadsheet,
  FileText,
  FileVideo,
  Folder,
  Globe,
  PlayCircle,
} from "lucide-react";
import type { FolderFlat } from "@/lib/folders";
import type { ResourceWithRelations } from "@/lib/types";

export type ExplorerItem =
  | { key: string; kind: "folder"; id: string; name: string; folder: FolderFlat }
  | { key: string; kind: "resource"; id: string; name: string; resource: ResourceWithRelations };

export type ViewMode = "icons" | "list" | "details";
export type SortKey = "name" | "date" | "type" | "size";
export type SortState = { key: SortKey; dir: "asc" | "desc" };

/** Type MIME utilisé pour le glisser-déposer interne */
export const DRAG_MIME = "application/x-rt-explorer";
export type DragPayload = { folders: string[]; resources: string[] };

export const folderKey = (id: string) => `f:${id}`;
export const resourceKey = (id: string) => `r:${id}`;

export function splitKeys(keys: Iterable<string>): DragPayload {
  const folders: string[] = [];
  const resources: string[] = [];
  for (const key of keys) {
    if (key.startsWith("f:")) folders.push(key.slice(2));
    else if (key.startsWith("r:")) resources.push(key.slice(2));
  }
  return { folders, resources };
}

function extensionOf(resource: ResourceWithRelations) {
  const name = resource.fileName ?? resource.filePath ?? "";
  const match = name.toLowerCase().match(/\.([a-z0-9]{1,6})(?:$|\?)/);
  return match?.[1] ?? "";
}

export function getResourceIcon(resource: ResourceWithRelations): LucideIcon {
  if (resource.type === "LINK") {
    if (resource.url && /youtu\.?be/.test(resource.url)) return PlayCircle;
    return Globe;
  }
  const mime = resource.mimeType ?? "";
  const ext = extensionOf(resource);
  if (mime === "application/pdf" || ext === "pdf") return FileText;
  if (mime.startsWith("image/")) return FileImage;
  if (mime.startsWith("video/")) return FileVideo;
  if (["zip", "rar", "7z", "gz", "tar"].includes(ext)) return FileArchive;
  if (["xls", "xlsx", "csv", "ods"].includes(ext)) return FileSpreadsheet;
  if (["txt", "cfg", "conf", "json", "yaml", "yml", "py", "sh", "xml"].includes(ext)) return FileCode;
  if (["doc", "docx", "odt", "md", "ppt", "pptx"].includes(ext)) return FileText;
  return File;
}

export function getItemIcon(item: ExplorerItem): LucideIcon {
  return item.kind === "folder" ? Folder : getResourceIcon(item.resource);
}

export function getItemTypeLabel(item: ExplorerItem): string {
  if (item.kind === "folder") return "Dossier de fichiers";
  const resource = item.resource;
  if (resource.type === "LINK") {
    if (resource.url && /youtu\.?be/.test(resource.url)) return "Vidéo YouTube";
    if (resource.url?.includes("drive.google.com")) return "Lien Google Drive";
    return "Lien web";
  }
  const ext = extensionOf(resource);
  if (resource.mimeType === "application/pdf" || ext === "pdf") return "Document PDF";
  return ext ? `Fichier ${ext.toUpperCase()}` : "Fichier";
}

export function formatSize(bytes?: number | null): string {
  if (bytes == null) return "";
  if (bytes < 1024) return `${bytes} o`;
  if (bytes < 1024 * 1024) return `${Math.ceil(bytes / 1024)} Ko`;
  return `${(bytes / (1024 * 1024)).toFixed(1).replace(".", ",")} Mo`;
}

export function formatDate(value: string | Date): string {
  return new Date(value).toLocaleString("fr-FR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function getItemDate(item: ExplorerItem): string {
  return item.kind === "folder"
    ? item.folder.updatedAt
    : (item.resource.updatedAt as unknown as string);
}

export function getItemSize(item: ExplorerItem): number | null {
  return item.kind === "resource" ? item.resource.fileSize ?? null : null;
}

/** Tri façon Windows : dossiers toujours en premier, puis selon la colonne. */
export function sortItems(items: ExplorerItem[], sort: SortState): ExplorerItem[] {
  const factor = sort.dir === "asc" ? 1 : -1;
  const byName = (a: ExplorerItem, b: ExplorerItem) =>
    a.name.localeCompare(b.name, "fr", { numeric: true, sensitivity: "base" });

  return [...items].sort((a, b) => {
    if (a.kind !== b.kind) return a.kind === "folder" ? -1 : 1;
    let result = 0;
    if (sort.key === "date") {
      result = new Date(getItemDate(a)).getTime() - new Date(getItemDate(b)).getTime();
    } else if (sort.key === "type") {
      result = getItemTypeLabel(a).localeCompare(getItemTypeLabel(b), "fr");
    } else if (sort.key === "size") {
      result = (getItemSize(a) ?? -1) - (getItemSize(b) ?? -1);
    }
    if (result === 0) result = byName(a, b);
    return result * factor;
  });
}
