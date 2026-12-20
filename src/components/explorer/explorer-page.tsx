"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ArrowUpDown,
  ChevronDown,
  ChevronRight,
  ClipboardPaste,
  Clock,
  Download,
  ExternalLink,
  FilePlus2,
  FileUp,
  FolderInput,
  FolderOpen,
  FolderPlus,
  FolderUp,
  HardDrive,
  LayoutGrid,
  List,
  Pencil,
  Plus,
  RefreshCw,
  Rows3,
  Scissors,
  Search,
  Settings2,
  Star,
  StarOff,
  Trash2,
  X,
} from "lucide-react";
import { AppHeader } from "@/components/layout/app-header";
import { ResourceFormDialog } from "@/components/resources/resource-form-dialog";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ContextMenu, type ContextMenuEntry } from "@/components/explorer/context-menu";
import { ExplorerItems } from "@/components/explorer/explorer-items";
import { FolderTree, TREE_ROOT_KEY, type SpecialView } from "@/components/explorer/folder-tree";
import {
  DRAG_MIME,
  folderKey,
  resourceKey,
  sortItems,
  splitKeys,
  type DragPayload,
  type ExplorerItem,
  type SortKey,
  type SortState,
  type ViewMode,
} from "@/components/explorer/explorer-utils";
import {
  buildFolderIndex,
  fetchFolders,
  getDescendantIds,
  getFolderPath,
  uniqueSiblingName,
  type FolderFlat,
} from "@/lib/folders";
import { cn, getResourceOpenHref } from "@/lib/utils";
import { useAppActions } from "@/providers/app-actions-provider";
import {
  pickedFromDataTransfer,
  pickedFromFileList,
  type PickedFile,
} from "@/lib/folder-upload";
import type { ResourceWithRelations } from "@/lib/types";

/* ---------- préférences locales (affichage, tri, arborescence) ---------- */

const PREFS_KEY = "explorer-prefs-v1";
type Prefs = { mode: ViewMode; sort: SortState; expanded: string[] };
const defaultPrefs: Prefs = {
  mode: "details",
  sort: { key: "name", dir: "asc" },
  expanded: [TREE_ROOT_KEY],
};

function loadPrefs(): Prefs {
  try {
    const raw = window.localStorage.getItem(PREFS_KEY);
    return raw ? { ...defaultPrefs, ...JSON.parse(raw) } : defaultPrefs;
  } catch {
    return defaultPrefs;
  }
}

function savePrefs(prefs: Prefs) {
  try {
    window.localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch {
    /* stockage indisponible : on ignore */
  }
}

/* ---------- appels API ---------- */

async function fetchExplorer(folderId: string | null, view: SpecialView | null, q: string) {
  const params = new URLSearchParams();
  if (view) params.set("view", view);
  else if (folderId) params.set("folder", folderId);
  if (q) params.set("q", q);
  const response = await fetch(`/api/explorer?${params.toString()}`);
  if (!response.ok) throw new Error("Impossible de charger le dossier");
  return (await response.json()) as { resources: ResourceWithRelations[] };
}

async function api(url: string, method: string, body?: unknown) {
  const response = await fetch(url, {
    method,
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data?.error || "Opération impossible");
  return data;
}

/** Taille max d'un fichier (envoi direct navigateur → Vercel Blob). */
const MAX_UPLOAD_BYTES = 50 * 1024 * 1024;
/** Envois simultanés lors d'un import de dossier. */
const UPLOAD_CONCURRENCY = 3;

/** Exécute `worker` sur chaque élément, `limit` à la fois. */
async function runPool<T>(items: T[], limit: number, worker: (item: T) => Promise<void>) {
  let next = 0;
  const lanes = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) await worker(items[next++]);
  });
  await Promise.all(lanes);
}

function chunk<T>(list: T[], size: number) {
  const out: T[][] = [];
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));
  return out;
}

const VIEW_LABELS: Record<SpecialView, string> = { favorites: "Favoris", recent: "Récents" };

type Notice = { type: "info" | "error"; text: string } | null;
type MenuState = { x: number; y: number; entries: ContextMenuEntry[] } | null;

export function ExplorerPageClient() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();
  const { openAddResource, setDefaultFolderId } = useAppActions();

  const rawView = searchParams.get("view");
  const view: SpecialView | null = rawView === "favorites" || rawView === "recent" ? rawView : null;
  const folderId = view ? null : searchParams.get("folder") || null;

  /* ----- préférences ----- */
  const [prefs, setPrefs] = useState<Prefs>(() =>
    typeof window === "undefined" ? defaultPrefs : loadPrefs()
  );
  useEffect(() => {
    savePrefs(prefs);
  }, [prefs]);
  const expanded = useMemo(() => new Set(prefs.expanded), [prefs.expanded]);

  /* ----- données ----- */
  const { data: folders = [] } = useQuery({ queryKey: ["folders"], queryFn: fetchFolders });
  const index = useMemo(() => buildFolderIndex(folders), [folders]);
  const path = useMemo(() => getFolderPath(index, folderId), [index, folderId]);
  const currentFolder = folderId ? index.byId.get(folderId) ?? null : null;

  const [searchInput, setSearchInput] = useState("");
  const [q, setQ] = useState("");
  useEffect(() => {
    const timer = window.setTimeout(() => setQ(searchInput.trim()), 250);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  const explorerQuery = useQuery({
    queryKey: ["explorer", folderId, view, q],
    queryFn: () => fetchExplorer(folderId, view, q),
  });

  const items = useMemo(() => {
    const list: ExplorerItem[] = [];
    if (!view) {
      let childFolders: FolderFlat[];
      if (q) {
        // Recherche : dossiers du sous-arbre dont le nom correspond
        const scope = folderId
          ? getDescendantIds(index, folderId).filter((id) => id !== folderId)
          : folders.map((f) => f.id);
        const needle = q.toLowerCase();
        childFolders = scope
          .map((id) => index.byId.get(id)!)
          .filter((f) => f && f.name.toLowerCase().includes(needle));
      } else {
        childFolders = index.childrenOf.get(folderId) ?? [];
      }
      for (const folder of childFolders) {
        list.push({ key: folderKey(folder.id), kind: "folder", id: folder.id, name: folder.name, folder });
      }
    }
    for (const resource of explorerQuery.data?.resources ?? []) {
      list.push({
        key: resourceKey(resource.id),
        kind: "resource",
        id: resource.id,
        name: resource.title,
        resource,
      });
    }
    return sortItems(list, prefs.sort);
  }, [view, q, folderId, index, folders, explorerQuery.data, prefs.sort]);

  const itemByKey = useMemo(() => new Map(items.map((item) => [item.key, item])), [items]);

  /* ----- état d'interaction ----- */
  const [rawSelected, setSelected] = useState<Set<string>>(new Set());
  const selected = useMemo(() => {
    const kept = [...rawSelected].filter((key) => itemByKey.has(key));
    return kept.length === rawSelected.size ? rawSelected : new Set(kept);
  }, [rawSelected, itemByKey]);
  const [anchorKey, setAnchorKey] = useState<string | null>(null);
  const [focusedKey, setFocusedKey] = useState<string | null>(null);
  const [renamingKey, setRenamingKey] = useState<string | null>(null);
  const [clipboard, setClipboard] = useState<{ keys: Set<string> } | null>(null);
  const [menu, setMenu] = useState<MenuState>(null);
  const [notice, setNotice] = useState<Notice>(null);
  const [dropTargetKey, setDropTargetKey] = useState<string | null>(null);
  const [paneDropActive, setPaneDropActive] = useState(false);
  const [deleteRequest, setDeleteRequest] = useState<DragPayload | null>(null);
  const [moveRequest, setMoveRequest] = useState<DragPayload | null>(null);
  const [editingResource, setEditingResource] = useState<ResourceWithRelations | null>(null);
  const [busy, setBusy] = useState(false);
  const draggingRef = useRef<DragPayload | null>(null);
  const pointerTypeRef = useRef<string>("mouse");
  const paneRef = useRef<HTMLDivElement>(null);

  // Changement de dossier : on réinitialise l'état local et on déplie les ancêtres
  const locationKey = `${view ?? ""}|${folderId ?? ""}`;
  const [prevLocation, setPrevLocation] = useState<string | null>(null);
  const [prevPathKey, setPrevPathKey] = useState("");
  const pathKey = path.map((f) => f.id).join("/");
  if (prevLocation !== locationKey) {
    setPrevLocation(locationKey);
    if (prevLocation !== null) {
      setSelected(new Set());
      setAnchorKey(null);
      setFocusedKey(null);
      setRenamingKey(null);
      setSearchInput("");
      setQ("");
    }
  }
  if (prevPathKey !== pathKey) {
    setPrevPathKey(pathKey);
    const missing = path.slice(0, -1).filter((f) => !prefs.expanded.includes(f.id));
    if (path.length && (missing.length || !prefs.expanded.includes(TREE_ROOT_KEY))) {
      setPrefs((current) => ({
        ...current,
        expanded: [...new Set([...current.expanded, TREE_ROOT_KEY, ...missing.map((f) => f.id)])],
      }));
    }
  }

  // Le bouton « Ajouter » global crée dans le dossier ouvert
  useEffect(() => {
    setDefaultFolderId(folderId);
    return () => setDefaultFolderId(null);
  }, [folderId, setDefaultFolderId]);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(null), notice.type === "error" ? 6000 : 3500);
    return () => window.clearTimeout(timer);
  }, [notice]);

  const refresh = useCallback(() => {
    for (const key of ["folders", "explorer", "categories", "resources", "stats", "history", "tags", "collections"]) {
      queryClient.invalidateQueries({ queryKey: [key] });
    }
  }, [queryClient]);

  /* ----- navigation ----- */
  const navigate = useCallback(
    (target: string | null) => router.push(target ? `/explorer?folder=${target}` : "/explorer"),
    [router]
  );
  const navigateView = useCallback((v: SpecialView) => router.push(`/explorer?view=${v}`), [router]);
  const goUp = useCallback(() => {
    if (view) return navigate(null);
    if (currentFolder) navigate(currentFolder.parentId);
  }, [view, currentFolder, navigate]);

  const openItem = useCallback(
    (item: ExplorerItem) => {
      if (item.kind === "folder") navigate(item.id);
      else router.push(`/resources/${item.id}`);
    },
    [navigate, router]
  );

  /* ----- opérations ----- */
  async function run<T>(label: string | null, task: () => Promise<T>) {
    setBusy(true);
    try {
      const result = await task();
      if (label) setNotice({ type: "info", text: label });
      return result;
    } catch (error) {
      setNotice({ type: "error", text: error instanceof Error ? error.message : "Erreur" });
      return undefined;
    } finally {
      setBusy(false);
      refresh();
    }
  }

  async function createFolder() {
    if (view) return;
    const siblings = index.childrenOf.get(folderId) ?? [];
    const name = uniqueSiblingName("Nouveau dossier", siblings);
    const created = await run(null, () =>
      api("/api/folders", "POST", { name, parentId: folderId }) as Promise<FolderFlat>
    );
    if (!created) return;
    // Insère immédiatement dans le cache puis passe en renommage, comme Windows
    queryClient.setQueryData<FolderFlat[]>(["folders"], (current = []) =>
      current.some((f) => f.id === created.id) ? current : [...current, created]
    );
    const key = folderKey(created.id);
    setSelected(new Set([key]));
    setFocusedKey(key);
    setAnchorKey(key);
    setRenamingKey(key);
  }

  async function renameItem(item: ExplorerItem, value: string | null) {
    setRenamingKey(null);
    const name = value?.trim();
    if (!name || name === item.name) return;
    await run(null, () =>
      item.kind === "folder"
        ? api(`/api/folders/${item.id}`, "PATCH", { name })
        : api(`/api/resources/${item.id}`, "PATCH", { title: name })
    );
  }

  /** Filtre les déplacements impossibles ou inutiles. */
  function validMove(payload: DragPayload, targetId: string | null) {
    const folderIds = payload.folders.filter((id) => {
      const folder = index.byId.get(id);
      if (!folder) return false;
      if ((folder.parentId ?? null) === targetId) return false;
      if (targetId && getDescendantIds(index, id).includes(targetId)) return false;
      return true;
    });
    const resourceIds = payload.resources.filter((id) => {
      const item = itemByKey.get(resourceKey(id));
      return !item || item.kind !== "resource" || (item.resource.categoryId ?? null) !== targetId;
    });
    return { folders: folderIds, resources: resourceIds };
  }

  async function moveItems(payload: DragPayload, targetId: string | null) {
    const blocked =
      targetId !== null &&
      payload.folders.some((id) => getDescendantIds(index, id).includes(targetId));
    const move = validMove(payload, targetId);
    const count = move.folders.length + move.resources.length;
    if (!count) {
      if (blocked) {
        setNotice({ type: "error", text: "Impossible de déplacer un dossier dans lui-même." });
      }
      return;
    }
    const targetName = targetId ? index.byId.get(targetId)?.name ?? "dossier" : "Ressources";
    await run(`${count} élément(s) déplacé(s) vers « ${targetName} »`, async () => {
      for (const id of move.folders) {
        await api(`/api/folders/${id}`, "PATCH", { parentId: targetId });
      }
      for (const ids of chunk(move.resources, 100)) {
        await api("/api/resources/bulk", "PATCH", { ids, action: "setCategory", categoryId: targetId });
      }
    });
    setClipboard(null);
  }

  async function deleteItems(payload: DragPayload) {
    const count = payload.folders.length + payload.resources.length;
    await run(`${count} élément(s) supprimé(s)`, async () => {
      // Supprimer d'abord les dossiers « racines » de la sélection
      const all = new Set(payload.folders);
      const tops = payload.folders.filter((id) => {
        const ancestors = getFolderPath(index, id).slice(0, -1);
        return !ancestors.some((a) => all.has(a.id));
      });
      for (const id of tops) await api(`/api/folders/${id}`, "DELETE");
      for (const ids of chunk(payload.resources, 100)) {
        await api("/api/resources/bulk", "PATCH", { ids, action: "delete" }).catch(() => undefined);
      }
    });
  }

  async function setFavorite(resourceIds: string[], favorite: boolean) {
    if (!resourceIds.length) return;
    await run(favorite ? "Ajouté aux favoris" : "Retiré des favoris", async () => {
      for (const ids of chunk(resourceIds, 100)) {
        await api("/api/resources/bulk", "PATCH", { ids, action: favorite ? "favorite" : "unfavorite" });
      }
    });
  }

  /** Cible des sélecteurs de fichiers / dossier (dossier ouvert, ou dossier cliqué dans l'arborescence). */
  const uploadTargetRef = useRef<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const folderInputRef = useRef<HTMLInputElement>(null);

  function pickUpload(kind: "files" | "folder", targetId: string | null) {
    uploadTargetRef.current = targetId;
    const input = kind === "files" ? fileInputRef.current : folderInputRef.current;
    if (!input) return;
    input.value = ""; // permet de réimporter le même dossier
    input.click();
  }

  /**
   * Importe des fichiers, en recréant leurs dossiers sous `targetId`.
   * Un dossier de même nom déjà présent est réutilisé (fusion, comme Windows).
   */
  async function uploadPicked(picked: PickedFile[], targetId: string | null) {
    if (!picked.length) {
      setNotice({ type: "error", text: "Aucun fichier à importer (dossier vide ?)." });
      return;
    }
    if (
      picked.length > 300 &&
      !window.confirm(`Importer ${picked.length} fichiers ? Cela peut prendre plusieurs minutes.`)
    ) {
      return;
    }

    const tooBig = picked.filter(({ file }) => file.size > MAX_UPLOAD_BYTES);
    const toUpload = picked.filter(({ file }) => file.size <= MAX_UPLOAD_BYTES);
    const failed: string[] = tooBig.map(({ file }) => `${file.name} (> 50 Mo)`);
    let createdFolders = 0;
    let done = 0;

    const { uploadResourceFile } = await import("@/lib/client-upload");

    const ok = await run(null, async () => {
      // 1. Dossiers : chemin « A/B » → id, créés parent avant enfant
      const folderIds = new Map<string, string | null>([["", targetId]]);
      const paths = [...new Set(toUpload.map(({ dirs }) => dirs.join("/")))]
        .flatMap((path) => path.split("/").map((_, i, parts) => parts.slice(0, i + 1).join("/")))
        .filter((path) => path !== "");
      for (const path of [...new Set(paths)].sort((a, b) => a.split("/").length - b.split("/").length)) {
        const parts = path.split("/");
        const name = parts.at(-1)!.slice(0, 120);
        const parentId = folderIds.get(parts.slice(0, -1).join("/")) ?? null;
        const existing = (index.childrenOf.get(parentId) ?? []).find(
          (folder) => folder.name.toLowerCase() === name.toLowerCase()
        );
        if (existing) {
          folderIds.set(path, existing.id);
          continue;
        }
        setNotice({ type: "info", text: `Création du dossier « ${name} »…` });
        const created = (await api("/api/folders", "POST", { name, parentId })) as FolderFlat;
        folderIds.set(path, created.id);
        createdFolders += 1;
      }

      // 2. Fichiers : un échec n'arrête pas les autres
      await runPool(toUpload, UPLOAD_CONCURRENCY, async ({ file, dirs }) => {
        try {
          const uploaded = await uploadResourceFile(file);
          await api("/api/resources", "POST", {
            title: file.name.slice(0, 191),
            type: "FILE",
            ...uploaded,
            categoryId: folderIds.get(dirs.join("/")) ?? targetId,
          });
        } catch {
          failed.push(file.name);
        }
        done += 1;
        setNotice({ type: "info", text: `Import ${done}/${toUpload.length} : ${file.name}` });
      });
      return true;
    });
    if (!ok) return;

    const imported = toUpload.length - (failed.length - tooBig.length);
    const summary = [
      `${imported} fichier(s) importé(s)`,
      createdFolders ? `${createdFolders} dossier(s) créé(s)` : null,
    ]
      .filter(Boolean)
      .join(", ");
    setNotice(
      failed.length
        ? {
            type: "error",
            text: `${summary}. ${failed.length} échec(s) : ${failed.slice(0, 5).join(", ")}${
              failed.length > 5 ? "…" : ""
            }`,
          }
        : { type: "info", text: summary }
    );
  }

  function paste() {
    if (!clipboard || view) return;
    void moveItems(splitKeys(clipboard.keys), folderId);
  }

  /* ----- sélection ----- */
  const selectedPayload = useMemo(() => splitKeys(selected), [selected]);
  const selectedResources = selectedPayload.resources
    .map((id) => itemByKey.get(resourceKey(id)))
    .filter((item): item is Extract<ExplorerItem, { kind: "resource" }> => item?.kind === "resource");
  const single = selected.size === 1 ? itemByKey.get([...selected][0]) ?? null : null;
  // Dossier que le bouton « Télécharger en ZIP » vise : celui sélectionné, sinon le dossier ouvert
  const zipFolderId = single ? (single.kind === "folder" ? single.id : null) : selected.size ? null : folderId;

  /**
   * Télécharge un dossier et tout son contenu en ZIP (l'archive est construite par le serveur).
   * Le serveur est d'abord interrogé : en cas de souci, un message s'affiche au lieu d'un fichier d'erreur.
   */
  function downloadFolderZip(id: string) {
    const name = index.byId.get(id)?.name ?? "dossier";
    const href = `/api/folders/${encodeURIComponent(id)}/zip`;
    setNotice({ type: "info", text: `Préparation du ZIP « ${name} »…` });
    void (async () => {
      let response: Response;
      try {
        response = await fetch(`${href}?check=1`, { cache: "no-store" });
      } catch {
        setNotice({ type: "error", text: "Téléchargement impossible : vérifie ta connexion Internet puis réessaie." });
        return;
      }
      if (!response.ok) {
        const data = (await response.json().catch(() => null)) as { error?: string } | null;
        const text =
          response.status === 401
            ? "Ta session a expiré : reconnecte-toi puis relance le téléchargement."
            : response.status === 404
              ? `Le dossier « ${name} » n'existe plus : actualise la page.`
              : data?.error ?? "Téléchargement impossible, réessaie plus tard.";
        setNotice({ type: "error", text: `ZIP « ${name} » : ${text}` });
        return;
      }
      const link = document.createElement("a");
      link.href = href;
      link.download = "";
      document.body.append(link);
      link.click();
      link.remove();
      setNotice({ type: "info", text: `Téléchargement du ZIP « ${name} » lancé.` });
    })();
  }

  function selectItem(item: ExplorerItem, event: React.MouseEvent | KeyboardEvent, opts?: { range?: boolean; toggle?: boolean }) {
    const toggle = opts?.toggle ?? ("ctrlKey" in event && (event.ctrlKey || event.metaKey));
    const range = opts?.range ?? ("shiftKey" in event && event.shiftKey);
    setFocusedKey(item.key);

    if (range && anchorKey && itemByKey.has(anchorKey)) {
      const keys = items.map((i) => i.key);
      const [a, b] = [keys.indexOf(anchorKey), keys.indexOf(item.key)].sort((x, y) => x - y);
      const rangeKeys = keys.slice(a, b + 1);
      setSelected((current) => new Set(toggle ? [...current, ...rangeKeys] : rangeKeys));
      return;
    }
    setAnchorKey(item.key);
    if (toggle) {
      setSelected((current) => {
        const next = new Set(current);
        if (next.has(item.key)) next.delete(item.key);
        else next.add(item.key);
        return next;
      });
    } else {
      setSelected(new Set([item.key]));
    }
  }

  function handleItemClick(item: ExplorerItem, event: React.MouseEvent) {
    event.stopPropagation();
    if (renamingKey) return;
    // Sur écran tactile, un appui ouvre directement (pas de double-clic fiable)
    if (pointerTypeRef.current === "touch" && !event.ctrlKey && !event.shiftKey) {
      openItem(item);
      return;
    }
    selectItem(item, event);
  }

  /* ----- menus contextuels ----- */
  function itemMenu(event: React.MouseEvent, item: ExplorerItem) {
    event.preventDefault();
    event.stopPropagation();
    let keys = selected;
    if (!selected.has(item.key)) {
      keys = new Set([item.key]);
      setSelected(keys);
      setAnchorKey(item.key);
    }
    setFocusedKey(item.key);
    const payload = splitKeys(keys);
    const isSingle = keys.size === 1;
    const resources = payload.resources
      .map((id) => itemByKey.get(resourceKey(id)))
      .filter((i): i is Extract<ExplorerItem, { kind: "resource" }> => i?.kind === "resource");
    const allFavorite = resources.length > 0 && resources.every((r) => r.resource.isFavorite);

    const entries: ContextMenuEntry[] = [];
    if (isSingle) {
      entries.push({ label: "Ouvrir", icon: FolderOpen, bold: true, shortcut: "Entrée", onSelect: () => openItem(item) });
      if (item.kind === "resource") {
        entries.push({
          label: "Ouvrir le lien / fichier",
          icon: ExternalLink,
          onSelect: () => window.open(getResourceOpenHref(item.resource), "_blank", "noopener,noreferrer"),
        });
      }
      if (item.kind === "folder") {
        entries.push({ label: "Télécharger en ZIP", icon: Download, onSelect: () => downloadFolderZip(item.id) });
      }
      if (q || view) {
        const parentId = item.kind === "folder" ? item.folder.parentId : item.resource.categoryId;
        entries.push({ label: "Ouvrir l'emplacement", icon: FolderInput, onSelect: () => navigate(parentId ?? null) });
      }
      entries.push({ type: "separator" });
    }
    if (resources.length) {
      entries.push(
        allFavorite
          ? { label: "Retirer des favoris", icon: StarOff, onSelect: () => void setFavorite(resources.map((r) => r.id), false) }
          : { label: "Ajouter aux favoris", icon: Star, onSelect: () => void setFavorite(resources.map((r) => r.id), true) }
      );
      entries.push({ type: "separator" });
    }
    entries.push(
      { label: "Couper", icon: Scissors, shortcut: "Ctrl+X", onSelect: () => setClipboard({ keys: new Set(keys) }) },
      { label: "Déplacer vers…", icon: FolderInput, onSelect: () => setMoveRequest(payload) },
      { type: "separator" },
      { label: "Renommer", icon: Pencil, shortcut: "F2", disabled: !isSingle, onSelect: () => setRenamingKey(item.key) },
      { label: "Supprimer", icon: Trash2, shortcut: "Suppr", destructive: true, onSelect: () => setDeleteRequest(payload) }
    );
    if (isSingle && item.kind === "resource") {
      entries.push(
        { type: "separator" },
        { label: "Propriétés", icon: Settings2, onSelect: () => setEditingResource(item.resource) }
      );
    }
    setMenu({ x: event.clientX, y: event.clientY, entries });
  }

  function backgroundMenu(event: React.MouseEvent) {
    event.preventDefault();
    setSelected(new Set());
    const entries: ContextMenuEntry[] = [
      {
        label: "Affichage : Détails",
        icon: Rows3,
        onSelect: () => setPrefs((p) => ({ ...p, mode: "details" })),
      },
      { label: "Affichage : Liste", icon: List, onSelect: () => setPrefs((p) => ({ ...p, mode: "list" })) },
      {
        label: "Affichage : Grandes icônes",
        icon: LayoutGrid,
        onSelect: () => setPrefs((p) => ({ ...p, mode: "icons" })),
      },
      { type: "separator" },
      { label: "Actualiser", icon: RefreshCw, shortcut: "F5", onSelect: refresh },
      { type: "separator" },
      { label: "Coller", icon: ClipboardPaste, shortcut: "Ctrl+V", disabled: !clipboard || !!view, onSelect: paste },
      { type: "separator" },
      { label: "Nouveau dossier", icon: FolderPlus, disabled: !!view, onSelect: () => void createFolder() },
      { label: "Nouvelle ressource", icon: FilePlus2, shortcut: "N", onSelect: openAddResource },
      { type: "separator" },
      { label: "Importer des fichiers…", icon: FileUp, disabled: !!view, onSelect: () => pickUpload("files", folderId) },
      { label: "Importer un dossier…", icon: FolderUp, disabled: !!view, onSelect: () => pickUpload("folder", folderId) },
    ];
    if (folderId) {
      entries.push(
        { type: "separator" },
        { label: "Télécharger ce dossier en ZIP", icon: Download, onSelect: () => downloadFolderZip(folderId) }
      );
    }
    setMenu({ x: event.clientX, y: event.clientY, entries });
  }

  function treeMenu(event: React.MouseEvent, folder: FolderFlat | null) {
    event.preventDefault();
    event.stopPropagation();
    const entries: ContextMenuEntry[] = [
      { label: "Ouvrir", icon: FolderOpen, bold: true, onSelect: () => navigate(folder?.id ?? null) },
      {
        label: "Nouveau dossier ici",
        icon: FolderPlus,
        onSelect: async () => {
          const siblings = index.childrenOf.get(folder?.id ?? null) ?? [];
          const name = uniqueSiblingName("Nouveau dossier", siblings);
          const created = await run(`Dossier « ${name} » créé`, () =>
            api("/api/folders", "POST", { name, parentId: folder?.id ?? null })
          );
          if (created) navigate(folder?.id ?? null);
        },
      },
      {
        label: "Importer un dossier ici…",
        icon: FolderUp,
        onSelect: () => pickUpload("folder", folder?.id ?? null),
      },
    ];
    if (folder) {
      const payload = { folders: [folder.id], resources: [] };
      entries.push(
        { label: "Coller", icon: ClipboardPaste, disabled: !clipboard, onSelect: () => clipboard && void moveItems(splitKeys(clipboard.keys), folder.id) },
        { label: "Télécharger en ZIP", icon: Download, onSelect: () => downloadFolderZip(folder.id) },
        { type: "separator" },
        { label: "Déplacer vers…", icon: FolderInput, onSelect: () => setMoveRequest(payload) },
        { label: "Supprimer", icon: Trash2, destructive: true, onSelect: () => setDeleteRequest(payload) }
      );
    }
    setMenu({ x: event.clientX, y: event.clientY, entries });
  }

  /* ----- glisser-déposer ----- */
  function handleDragStart(event: React.DragEvent, item: ExplorerItem) {
    let keys = selected;
    if (!selected.has(item.key)) {
      keys = new Set([item.key]);
      setSelected(keys);
      setAnchorKey(item.key);
    }
    const payload = splitKeys(keys);
    draggingRef.current = payload;
    event.dataTransfer.setData(DRAG_MIME, JSON.stringify(payload));
    event.dataTransfer.effectAllowed = "move";
  }

  function folderUnderPointer(event: React.DragEvent) {
    const element = (event.target as HTMLElement).closest<HTMLElement>("[data-item^='f:']");
    return element?.dataset.item?.slice(2) ?? null;
  }

  function handlePaneDragOver(event: React.DragEvent) {
    const types = event.dataTransfer.types;
    const internal = types.includes(DRAG_MIME);
    const files = types.includes("Files");
    if (!internal && !files) return;

    const targetFolder = folderUnderPointer(event);
    const dragging = draggingRef.current;
    if (internal && targetFolder && dragging?.folders.includes(targetFolder)) {
      setDropTargetKey(null);
      return; // pas de dépôt sur soi-même
    }
    if (!targetFolder && view) return; // vues spéciales : pas de dépôt en fond
    event.preventDefault();
    event.dataTransfer.dropEffect = files ? "copy" : "move";
    setDropTargetKey(targetFolder ? folderKey(targetFolder) : null);
    setPaneDropActive(files && !targetFolder);
  }

  function handlePaneDrop(event: React.DragEvent) {
    const targetFolder = folderUnderPointer(event);
    const target = targetFolder ?? folderId;
    setDropTargetKey(null);
    setPaneDropActive(false);
    draggingRef.current = null;

    if (event.dataTransfer.types.includes(DRAG_MIME)) {
      event.preventDefault();
      try {
        const payload = JSON.parse(event.dataTransfer.getData(DRAG_MIME)) as DragPayload;
        void moveItems(payload, target);
      } catch {
        /* données invalides */
      }
      return;
    }
    if (event.dataTransfer.types.includes("Files")) {
      event.preventDefault();
      // Lecture des dossiers déposés (et de leurs sous-dossiers)
      const read = pickedFromDataTransfer(event.dataTransfer);
      void read()
        .then((picked) => uploadPicked(picked, target))
        .catch(() => setNotice({ type: "error", text: "Impossible de lire les éléments déposés." }));
    }
  }

  /* ----- clavier ----- */
  const dialogsOpen = !!deleteRequest || !!moveRequest || !!editingResource;

  useEffect(() => {
    function columnsInView() {
      const nodes = paneRef.current?.querySelectorAll<HTMLElement>("[data-item]");
      if (!nodes || nodes.length < 2) return 1;
      const top = nodes[0].offsetTop;
      let cols = 0;
      for (const node of nodes) {
        if (node.offsetTop !== top) break;
        cols += 1;
      }
      return Math.max(1, cols);
    }

    function onKeyDown(event: KeyboardEvent) {
      const state = { items, selected, focusedKey, single, renamingKey, menu };
      const target = event.target as HTMLElement;
      if (
        state.menu ||
        state.renamingKey ||
        dialogsOpen ||
        target.closest("input, textarea, select, [contenteditable=true], [role=dialog]") ||
        document.querySelector("[role=dialog]")
      ) {
        return;
      }
      const ctrl = event.ctrlKey || event.metaKey;
      const key = event.key;

      if (key === "F5") {
        event.preventDefault();
        refresh();
        return;
      }
      if (event.altKey && key === "ArrowLeft") return router.back();
      if (event.altKey && key === "ArrowRight") return window.history.forward();
      if ((event.altKey && key === "ArrowUp") || key === "Backspace") {
        event.preventDefault();
        return goUp();
      }
      if (ctrl && key.toLowerCase() === "a") {
        event.preventDefault();
        setSelected(new Set(state.items.map((i) => i.key)));
        return;
      }
      if (ctrl && key.toLowerCase() === "x" && state.selected.size) {
        event.preventDefault();
        setClipboard({ keys: new Set(state.selected) });
        setNotice({ type: "info", text: `${state.selected.size} élément(s) coupé(s) — Ctrl+V pour coller` });
        return;
      }
      if (ctrl && key.toLowerCase() === "v") {
        event.preventDefault();
        paste();
        return;
      }
      if (key === "Escape") {
        setSelected(new Set());
        setClipboard(null);
        return;
      }
      if (key === "Delete" && state.selected.size) {
        event.preventDefault();
        setDeleteRequest(splitKeys(state.selected));
        return;
      }
      if (key === "F2" && state.single) {
        event.preventDefault();
        setRenamingKey(state.single.key);
        return;
      }
      if (key === "Enter") {
        const item = state.single ?? (state.focusedKey ? itemByKey.get(state.focusedKey) : null);
        if (item) {
          event.preventDefault();
          openItem(item);
        }
        return;
      }
      if (["ArrowDown", "ArrowUp", "ArrowLeft", "ArrowRight", "Home", "End"].includes(key)) {
        if (!state.items.length) return;
        event.preventDefault();
        const keys = state.items.map((i) => i.key);
        const current = state.focusedKey ? keys.indexOf(state.focusedKey) : -1;
        const cols = prefs.mode === "details" ? 1 : columnsInView();
        let next = current;
        if (key === "Home") next = 0;
        else if (key === "End") next = keys.length - 1;
        else if (key === "ArrowDown") next = current < 0 ? 0 : current + cols;
        else if (key === "ArrowUp") next = current < 0 ? 0 : current - cols;
        else if (key === "ArrowRight") next = current + 1;
        else if (key === "ArrowLeft") next = current - 1;
        next = Math.max(0, Math.min(keys.length - 1, next));
        const item = state.items[next];
        selectItem(item, event, { range: event.shiftKey, toggle: false });
        paneRef.current
          ?.querySelector(`[data-item="${CSS.escape(item.key)}"]`)
          ?.scrollIntoView({ block: "nearest" });
      }
    }

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  });

  /* ----- rendu ----- */
  const locationLabel = view ? VIEW_LABELS[view] : currentFolder?.name ?? "Ressources";
  const folderCount = items.filter((i) => i.kind === "folder").length;
  const allSelectedFavorite =
    selectedResources.length > 0 && selectedResources.every((r) => r.resource.isFavorite);

  return (
    <div className="flex h-dvh min-h-0 flex-col overflow-hidden">
      <AppHeader
        title="Explorateur"
        description="Organise tes ressources en dossiers, comme dans l'explorateur Windows."
        onAddClick={openAddResource}
      />

      {/* Barre d'adresse */}
      <div className="flex items-center gap-1 border-b border-border/60 bg-card/60 px-2 py-1.5 sm:px-3">
        <Button variant="ghost" size="icon" className="size-8" aria-label="Précédent (Alt+←)" title="Précédent (Alt+←)" onClick={() => router.back()}>
          <ArrowLeft className="size-4" />
        </Button>
        <Button variant="ghost" size="icon" className="size-8" aria-label="Suivant (Alt+→)" title="Suivant (Alt+→)" onClick={() => window.history.forward()}>
          <ArrowRight className="size-4" />
        </Button>
        <Button
          variant="ghost"
          size="icon"
          className="size-8"
          aria-label="Dossier parent (Alt+↑)"
          title="Dossier parent (Alt+↑)"
          disabled={!view && !folderId}
          onClick={goUp}
        >
          <ArrowUp className="size-4" />
        </Button>

        <div className="flex h-8 min-w-0 flex-1 items-center gap-0.5 overflow-x-auto rounded-md border border-border/70 bg-background px-1.5 text-sm [scrollbar-width:none]">
          {view ? (
            <>
              {view === "favorites" ? <Star className="size-4 shrink-0 text-amber-500" /> : <Clock className="size-4 shrink-0 text-primary" />}
              <ChevronRight className="size-3.5 shrink-0 text-muted-foreground" />
              <span className="shrink-0 px-1">Accès rapide</span>
              <ChevronRight className="size-3.5 shrink-0 text-muted-foreground" />
              <span className="shrink-0 px-1 font-medium">{VIEW_LABELS[view]}</span>
            </>
          ) : (
            <>
              <HardDrive className="size-4 shrink-0 text-primary" />
              {[{ id: null as string | null, name: "Ressources" }, ...path].map((segment, i, all) => (
                <span key={segment.id ?? "root"} className="flex shrink-0 items-center">
                  <ChevronRight className="size-3.5 text-muted-foreground" />
                  <button
                    type="button"
                    onClick={() => navigate(segment.id)}
                    onDragOver={(event) => {
                      if (event.dataTransfer.types.includes(DRAG_MIME)) event.preventDefault();
                    }}
                    onDrop={(event) => {
                      event.preventDefault();
                      event.stopPropagation();
                      try {
                        void moveItems(JSON.parse(event.dataTransfer.getData(DRAG_MIME)), segment.id);
                      } catch {
                        /* ignore */
                      }
                    }}
                    className={cn(
                      "rounded px-1.5 py-0.5 hover:bg-primary/10",
                      i === all.length - 1 && "font-medium"
                    )}
                  >
                    {segment.name}
                  </button>
                </span>
              ))}
            </>
          )}
        </div>

        <Button variant="ghost" size="icon" className="size-8" aria-label="Actualiser (F5)" title="Actualiser (F5)" onClick={refresh}>
          <RefreshCw className={cn("size-4", explorerQuery.isFetching && "animate-spin")} />
        </Button>

        <div className="relative hidden w-56 sm:block lg:w-72">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
          <input
            value={searchInput}
            onChange={(event) => setSearchInput(event.target.value)}
            onKeyDown={(event) => event.key === "Escape" && setSearchInput("")}
            placeholder={`Rechercher dans ${locationLabel}`}
            className="h-8 w-full rounded-md border border-border/70 bg-background pr-7 pl-8 text-sm outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/40"
          />
          {searchInput ? (
            <button
              type="button"
              aria-label="Effacer la recherche"
              onClick={() => setSearchInput("")}
              className="absolute top-1/2 right-1.5 -translate-y-1/2 rounded p-0.5 text-muted-foreground hover:text-foreground"
            >
              <X className="size-3.5" />
            </button>
          ) : null}
        </div>
      </div>

      {/* Barre de commandes */}
      <div className="flex items-center gap-0.5 overflow-x-auto border-b border-border/60 px-2 py-1 sm:px-3 [scrollbar-width:none]">
        <DropdownMenu>
          <DropdownMenuTrigger render={<Button variant="ghost" size="sm" className="gap-1.5" />}>
            <Plus className="size-4 text-primary" />
            Nouveau
            <ChevronDown className="size-3 opacity-60" />
          </DropdownMenuTrigger>
          <DropdownMenuContent className="w-60">
            <DropdownMenuItem disabled={!!view} onClick={() => void createFolder()}>
              <FolderPlus /> Dossier
            </DropdownMenuItem>
            <DropdownMenuItem onClick={openAddResource}>
              <FilePlus2 /> Ressource (lien ou fichier)
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem disabled={!!view} onClick={() => pickUpload("files", folderId)}>
              <FileUp /> Importer des fichiers…
            </DropdownMenuItem>
            <DropdownMenuItem disabled={!!view} onClick={() => pickUpload("folder", folderId)}>
              <FolderUp /> Importer un dossier…
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>

        {/* Sélecteurs cachés : fichiers multiples, ou dossier complet avec ses sous-dossiers */}
        <input
          ref={fileInputRef}
          type="file"
          multiple
          hidden
          onChange={(event) => void uploadPicked(pickedFromFileList(event.target.files), uploadTargetRef.current)}
        />
        <input
          ref={(element) => {
            folderInputRef.current = element;
            // Attribut non standard (non typé par React) : sélection d'un dossier entier
            element?.setAttribute("webkitdirectory", "");
          }}
          type="file"
          multiple
          hidden
          onChange={(event) => void uploadPicked(pickedFromFileList(event.target.files), uploadTargetRef.current)}
        />

        <span className="mx-1 h-5 w-px shrink-0 bg-border" />

        <ToolbarButton icon={Scissors} label="Couper" disabled={!selected.size} onClick={() => {
          setClipboard({ keys: new Set(selected) });
          setNotice({ type: "info", text: `${selected.size} élément(s) coupé(s)` });
        }} />
        <ToolbarButton icon={ClipboardPaste} label="Coller" disabled={!clipboard || !!view} onClick={paste} />
        <ToolbarButton icon={Pencil} label="Renommer" disabled={!single} onClick={() => single && setRenamingKey(single.key)} />
        <ToolbarButton icon={FolderInput} label="Déplacer vers" disabled={!selected.size} onClick={() => setMoveRequest(selectedPayload)} />
        <ToolbarButton icon={Trash2} label="Supprimer" disabled={!selected.size} onClick={() => setDeleteRequest(selectedPayload)} />
        <ToolbarButton
          icon={allSelectedFavorite ? StarOff : Star}
          label={allSelectedFavorite ? "Retirer des favoris" : "Favori"}
          disabled={!selectedResources.length}
          onClick={() => void setFavorite(selectedResources.map((r) => r.id), !allSelectedFavorite)}
        />
        <ToolbarButton
          icon={Download}
          label="Télécharger en ZIP"
          disabled={!zipFolderId}
          onClick={() => zipFolderId && downloadFolderZip(zipFolderId)}
        />

        <span className="flex-1" />

        <DropdownMenu>
          <DropdownMenuTrigger render={<Button variant="ghost" size="sm" className="gap-1.5" />}>
            <ArrowUpDown className="size-4" />
            <span className="hidden md:inline">Trier</span>
            <ChevronDown className="size-3 opacity-60" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-44">
            <DropdownMenuRadioGroup
              value={prefs.sort.key}
              onValueChange={(value) => setPrefs((p) => ({ ...p, sort: { ...p.sort, key: value as SortKey } }))}
            >
              <DropdownMenuRadioItem value="name">Nom</DropdownMenuRadioItem>
              <DropdownMenuRadioItem value="date">Modifié le</DropdownMenuRadioItem>
              <DropdownMenuRadioItem value="type">Type</DropdownMenuRadioItem>
              <DropdownMenuRadioItem value="size">Taille</DropdownMenuRadioItem>
            </DropdownMenuRadioGroup>
            <DropdownMenuSeparator />
            <DropdownMenuRadioGroup
              value={prefs.sort.dir}
              onValueChange={(value) => setPrefs((p) => ({ ...p, sort: { ...p.sort, dir: value as "asc" | "desc" } }))}
            >
              <DropdownMenuRadioItem value="asc">Croissant</DropdownMenuRadioItem>
              <DropdownMenuRadioItem value="desc">Décroissant</DropdownMenuRadioItem>
            </DropdownMenuRadioGroup>
          </DropdownMenuContent>
        </DropdownMenu>

        <DropdownMenu>
          <DropdownMenuTrigger render={<Button variant="ghost" size="sm" className="gap-1.5" />}>
            {prefs.mode === "icons" ? <LayoutGrid className="size-4" /> : prefs.mode === "list" ? <List className="size-4" /> : <Rows3 className="size-4" />}
            <span className="hidden md:inline">Affichage</span>
            <ChevronDown className="size-3 opacity-60" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-44">
            <DropdownMenuRadioGroup value={prefs.mode} onValueChange={(value) => setPrefs((p) => ({ ...p, mode: value as ViewMode }))}>
              <DropdownMenuRadioItem value="icons">Grandes icônes</DropdownMenuRadioItem>
              <DropdownMenuRadioItem value="list">Liste</DropdownMenuRadioItem>
              <DropdownMenuRadioItem value="details">Détails</DropdownMenuRadioItem>
            </DropdownMenuRadioGroup>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      {/* Volets */}
      <div className="flex min-h-0 flex-1">
        <aside className="hidden w-60 shrink-0 overflow-y-auto border-r border-border/60 bg-sidebar/60 md:block lg:w-64">
          <FolderTree
            index={index}
            currentFolderId={folderId}
            view={view}
            expanded={expanded}
            onToggle={(id) =>
              setPrefs((p) => {
                const next = new Set(p.expanded);
                if (next.has(id)) next.delete(id);
                else next.add(id);
                return { ...p, expanded: [...next] };
              })
            }
            onNavigate={navigate}
            onNavigateView={navigateView}
            onDropItems={(payload, target) => void moveItems(payload, target)}
            onFolderContextMenu={treeMenu}
          />
        </aside>

        <div
          ref={paneRef}
          role="region"
          aria-label={`Contenu de ${locationLabel}`}
          className={cn(
            "relative min-h-0 min-w-0 flex-1 overflow-auto bg-background/60",
            paneDropActive && "ring-2 ring-primary/50 ring-inset"
          )}
          onPointerDown={(event) => {
            pointerTypeRef.current = event.pointerType;
          }}
          onClick={(event) => {
            if (!(event.target as HTMLElement).closest("[data-item]")) setSelected(new Set());
          }}
          onContextMenu={(event) => {
            if (!(event.target as HTMLElement).closest("[data-item]")) backgroundMenu(event);
          }}
          onDragOver={handlePaneDragOver}
          onDragLeave={(event) => {
            if (!paneRef.current?.contains(event.relatedTarget as Node)) {
              setDropTargetKey(null);
              setPaneDropActive(false);
            }
          }}
          onDrop={handlePaneDrop}
          onDragEnd={() => {
            draggingRef.current = null;
            setDropTargetKey(null);
          }}
        >
          {explorerQuery.isLoading ? (
            <div className="space-y-1.5 p-3">
              {Array.from({ length: 8 }).map((_, i) => (
                <div key={i} className="h-7 animate-shimmer rounded" />
              ))}
            </div>
          ) : explorerQuery.isError ? (
            <p className="p-6 text-sm text-destructive">Impossible de charger ce dossier.</p>
          ) : items.length === 0 ? (
            <div className="flex h-full min-h-64 flex-col items-center justify-center gap-2 p-6 text-center text-sm text-muted-foreground">
              <FolderOpen className="size-10 opacity-40" />
              {q ? (
                <p>Aucun élément ne correspond à « {q} ».</p>
              ) : view ? (
                <p>{view === "favorites" ? "Aucun favori pour l'instant." : "Aucune ressource consultée récemment."}</p>
              ) : (
                <>
                  <p>Ce dossier est vide.</p>
                  <p className="text-xs">
                    Glisse des fichiers ou un dossier entier ici, ou utilise Nouveau → Importer un dossier.
                  </p>
                </>
              )}
            </div>
          ) : (
            <ExplorerItems
              items={items}
              mode={prefs.mode}
              selected={selected}
              focusedKey={focusedKey}
              cutKeys={clipboard?.keys ?? new Set()}
              renamingKey={renamingKey}
              dropTargetKey={dropTargetKey}
              sort={prefs.sort}
              onSort={(key) =>
                setPrefs((p) => ({
                  ...p,
                  sort: { key, dir: p.sort.key === key && p.sort.dir === "asc" ? "desc" : "asc" },
                }))
              }
              showLocation={!!q || !!view}
              onSelect={handleItemClick}
              onOpen={openItem}
              onContextMenu={itemMenu}
              onRename={(item, value) => void renameItem(item, value)}
              onDragStart={handleDragStart}
            />
          )}
        </div>
      </div>

      {/* Barre d'état */}
      <div className="flex h-7 shrink-0 items-center gap-3 border-t border-border/60 bg-card/60 px-3 text-xs text-muted-foreground">
        <span>
          {items.length} élément{items.length > 1 ? "s" : ""}
          {folderCount ? ` (${folderCount} dossier${folderCount > 1 ? "s" : ""})` : ""}
        </span>
        {selected.size ? (
          <span className="border-l border-border pl-3">
            {selected.size} élément{selected.size > 1 ? "s" : ""} sélectionné{selected.size > 1 ? "s" : ""}
          </span>
        ) : null}
        {busy ? <span className="border-l border-border pl-3">Opération en cours…</span> : null}
        {notice ? (
          <span
            role="status"
            className={cn("truncate border-l border-border pl-3", notice.type === "error" && "text-destructive")}
          >
            {notice.text}
          </span>
        ) : null}
        <span className="flex-1" />
        <div className="flex items-center gap-0.5">
          {(
            [
              ["details", Rows3, "Détails"],
              ["icons", LayoutGrid, "Grandes icônes"],
            ] as const
          ).map(([mode, Icon, label]) => (
            <button
              key={mode}
              type="button"
              aria-label={label}
              title={label}
              onClick={() => setPrefs((p) => ({ ...p, mode }))}
              className={cn("rounded p-0.5 hover:bg-primary/10", prefs.mode === mode && "bg-primary/15 text-foreground")}
            >
              <Icon className="size-3.5" />
            </button>
          ))}
        </div>
      </div>

      {menu ? <ContextMenu {...menu} onClose={() => setMenu(null)} /> : null}

      <DeleteDialog
        request={deleteRequest}
        index={index}
        onCancel={() => setDeleteRequest(null)}
        onConfirm={() => {
          const request = deleteRequest;
          setDeleteRequest(null);
          if (request) void deleteItems(request);
        }}
      />

      <MoveDialog
        request={moveRequest}
        index={index}
        onCancel={() => setMoveRequest(null)}
        onConfirm={(target) => {
          const request = moveRequest;
          setMoveRequest(null);
          if (request) void moveItems(request, target);
        }}
      />

      <ResourceFormDialog
        open={!!editingResource}
        onOpenChange={(open) => !open && setEditingResource(null)}
        resource={editingResource}
      />
    </div>
  );
}

function ToolbarButton({
  icon: Icon,
  label,
  disabled,
  onClick,
}: {
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <Button variant="ghost" size="sm" className="shrink-0 gap-1.5" disabled={disabled} onClick={onClick} title={label} aria-label={label}>
      <Icon className="size-4" />
      <span className="hidden xl:inline">{label}</span>
    </Button>
  );
}

/* ---------- boîte de dialogue : suppression ---------- */

function DeleteDialog({
  request,
  index,
  onCancel,
  onConfirm,
}: {
  request: DragPayload | null;
  index: ReturnType<typeof buildFolderIndex>;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const summary = useMemo(() => {
    if (!request) return null;
    const folderIds = new Set<string>();
    for (const id of request.folders) for (const d of getDescendantIds(index, id)) folderIds.add(d);
    let nestedResources = 0;
    for (const id of folderIds) nestedResources += index.byId.get(id)?._count.resources ?? 0;
    return {
      folders: request.folders.length,
      subFolders: folderIds.size - request.folders.length,
      resources: request.resources.length,
      nestedResources,
      singleName:
        request.folders.length + request.resources.length === 1 && request.folders[0]
          ? index.byId.get(request.folders[0])?.name
          : null,
    };
  }, [request, index]);

  return (
    <Dialog open={!!request} onOpenChange={(open) => !open && onCancel()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Supprimer définitivement ?</DialogTitle>
          <DialogDescription>
            {summary?.singleName
              ? `Le dossier « ${summary.singleName} » sera supprimé.`
              : `${(summary?.folders ?? 0) + (summary?.resources ?? 0)} élément(s) seront supprimés.`}
          </DialogDescription>
        </DialogHeader>
        {summary && (summary.folders > 0 || summary.resources > 0) ? (
          <ul className="space-y-1 rounded-lg bg-destructive/5 p-3 text-sm">
            {summary.folders ? (
              <li>
                {summary.folders} dossier(s)
                {summary.subFolders ? ` + ${summary.subFolders} sous-dossier(s)` : ""}
                {summary.nestedResources ? `, contenant ${summary.nestedResources} ressource(s)` : ""}
              </li>
            ) : null}
            {summary.resources ? <li>{summary.resources} ressource(s) sélectionnée(s)</li> : null}
            <li className="pt-1 text-xs text-muted-foreground">
              Il n&apos;y a pas de corbeille : cette action est irréversible. Pense à faire un export
              depuis Paramètres si besoin.
            </li>
          </ul>
        ) : null}
        <DialogFooter>
          <Button variant="outline" onClick={onCancel}>
            Annuler
          </Button>
          <Button variant="destructive" onClick={onConfirm} autoFocus>
            <Trash2 data-icon="inline-start" />
            Supprimer
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/* ---------- boîte de dialogue : déplacer vers ---------- */

function MoveDialog({
  request,
  index,
  onCancel,
  onConfirm,
}: {
  request: DragPayload | null;
  index: ReturnType<typeof buildFolderIndex>;
  onCancel: () => void;
  onConfirm: (targetId: string | null) => void;
}) {
  const [target, setTarget] = useState<string | null>(null);
  const [prevRequest, setPrevRequest] = useState(request);
  if (prevRequest !== request) {
    setPrevRequest(request);
    setTarget(null);
  }

  const blocked = useMemo(() => {
    const set = new Set<string>();
    for (const id of request?.folders ?? []) for (const d of getDescendantIds(index, id)) set.add(d);
    return set;
  }, [request, index]);

  const rows = useMemo(() => {
    const out: { folder: FolderFlat; depth: number }[] = [];
    const walk = (parent: string | null, depth: number) => {
      for (const folder of index.childrenOf.get(parent) ?? []) {
        out.push({ folder, depth });
        walk(folder.id, depth + 1);
      }
    };
    walk(null, 1);
    return out;
  }, [index]);

  return (
    <Dialog open={!!request} onOpenChange={(open) => !open && onCancel()}>
      <DialogContent className="flex max-h-[80vh] flex-col sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Déplacer vers…</DialogTitle>
          <DialogDescription>Choisis le dossier de destination.</DialogDescription>
        </DialogHeader>
        <div role="listbox" className="min-h-0 flex-1 overflow-y-auto rounded-lg border p-1">
          <button
            type="button"
            role="option"
            aria-selected={target === null}
            onClick={() => setTarget(null)}
            className={cn(
              "flex h-8 w-full items-center gap-2 rounded px-2 text-left text-sm",
              target === null ? "bg-primary/15" : "hover:bg-accent"
            )}
          >
            <HardDrive className="size-4 text-primary" />
            Ressources (racine)
          </button>
          {rows.map(({ folder, depth }) => {
            const disabled = blocked.has(folder.id);
            return (
              <button
                key={folder.id}
                type="button"
                role="option"
                aria-selected={target === folder.id}
                disabled={disabled}
                onClick={() => setTarget(folder.id)}
                onDoubleClick={() => onConfirm(folder.id)}
                style={{ paddingLeft: depth * 16 + 8 }}
                className={cn(
                  "flex h-8 w-full items-center gap-2 rounded pr-2 text-left text-sm disabled:opacity-40",
                  target === folder.id ? "bg-primary/15" : "hover:bg-accent"
                )}
              >
                <FolderOpen className="size-4 shrink-0 fill-amber-300/70 text-amber-500" />
                <span className="truncate">{folder.name}</span>
              </button>
            );
          })}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onCancel}>
            Annuler
          </Button>
          <Button onClick={() => onConfirm(target)}>
            <FolderInput data-icon="inline-start" />
            Déplacer
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
