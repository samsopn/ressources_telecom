"use client";

import { useState } from "react";
import { ChevronRight, Clock, Folder, FolderOpen, HardDrive, Star } from "lucide-react";
import { cn } from "@/lib/utils";
import type { FolderFlat, FolderIndex } from "@/lib/folders";
import { DRAG_MIME, type DragPayload } from "@/components/explorer/explorer-utils";

export type SpecialView = "favorites" | "recent";

type FolderTreeProps = {
  index: FolderIndex;
  currentFolderId: string | null;
  view: SpecialView | null;
  expanded: Set<string>;
  onToggle: (id: string) => void;
  onNavigate: (folderId: string | null) => void;
  onNavigateView: (view: SpecialView) => void;
  onDropItems: (payload: DragPayload, targetId: string | null) => void;
  onFolderContextMenu: (event: React.MouseEvent, folder: FolderFlat | null) => void;
};

/** Accepte le drop uniquement pour des éléments internes à l'explorateur */
function hasExplorerData(event: React.DragEvent) {
  return event.dataTransfer.types.includes(DRAG_MIME);
}

function readPayload(event: React.DragEvent): DragPayload | null {
  try {
    return JSON.parse(event.dataTransfer.getData(DRAG_MIME)) as DragPayload;
  } catch {
    return null;
  }
}

export function FolderTree({
  index,
  currentFolderId,
  view,
  expanded,
  onToggle,
  onNavigate,
  onNavigateView,
  onDropItems,
  onFolderContextMenu,
}: FolderTreeProps) {
  const [dropTarget, setDropTarget] = useState<string | null>(null);
  const ROOT = "__root__";

  function dropHandlers(targetKey: string, targetId: string | null) {
    return {
      onDragOver: (event: React.DragEvent) => {
        if (!hasExplorerData(event)) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = "move";
        if (dropTarget !== targetKey) setDropTarget(targetKey);
      },
      onDragLeave: () => setDropTarget((current) => (current === targetKey ? null : current)),
      onDrop: (event: React.DragEvent) => {
        setDropTarget(null);
        const payload = readPayload(event);
        if (!payload) return;
        event.preventDefault();
        onDropItems(payload, targetId);
      },
    };
  }

  function renderNode(folder: FolderFlat, depth: number): React.ReactNode {
    const children = index.childrenOf.get(folder.id) ?? [];
    const isOpen = expanded.has(folder.id);
    const isActive = !view && currentFolderId === folder.id;

    return (
      <li key={folder.id} role="treeitem" aria-expanded={children.length ? isOpen : undefined} aria-selected={isActive}>
        <div
          className={cn(
            "group flex h-7 cursor-default items-center gap-1 rounded-md pr-2 text-sm select-none",
            isActive
              ? "bg-primary/12 text-foreground"
              : "text-sidebar-foreground/85 hover:bg-sidebar-accent",
            dropTarget === folder.id && "bg-primary/20 ring-1 ring-primary/50"
          )}
          style={{ paddingLeft: depth * 14 + 4 }}
          onClick={() => onNavigate(folder.id)}
          onContextMenu={(event) => onFolderContextMenu(event, folder)}
          draggable
          onDragStart={(event) => {
            const payload: DragPayload = { folders: [folder.id], resources: [] };
            event.dataTransfer.setData(DRAG_MIME, JSON.stringify(payload));
            event.dataTransfer.effectAllowed = "move";
          }}
          {...dropHandlers(folder.id, folder.id)}
        >
          <button
            type="button"
            tabIndex={-1}
            aria-label={isOpen ? "Réduire" : "Développer"}
            className={cn(
              "flex size-5 shrink-0 items-center justify-center rounded text-muted-foreground hover:text-foreground",
              !children.length && "invisible"
            )}
            onClick={(event) => {
              event.stopPropagation();
              onToggle(folder.id);
            }}
          >
            <ChevronRight className={cn("size-3.5 transition-transform", isOpen && "rotate-90")} />
          </button>
          {isActive || isOpen ? (
            <FolderOpen className="size-4 shrink-0 fill-amber-300/70 text-amber-500" />
          ) : (
            <Folder className="size-4 shrink-0 fill-amber-300/70 text-amber-500" />
          )}
          <span className="truncate">{folder.name}</span>
        </div>
        {isOpen && children.length ? (
          <ul role="group">{children.map((child) => renderNode(child, depth + 1))}</ul>
        ) : null}
      </li>
    );
  }

  const roots = index.childrenOf.get(null) ?? [];
  const rootActive = !view && currentFolderId === null;
  const rootOpen = expanded.has(ROOT);

  return (
    <nav aria-label="Volet de navigation" className="space-y-4 p-2">
      <div>
        <p className="px-2 pb-1 text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
          Accès rapide
        </p>
        {(
          [
            { id: "favorites", label: "Favoris", icon: Star, iconClass: "text-amber-500" },
            { id: "recent", label: "Récents", icon: Clock, iconClass: "text-primary" },
          ] as const
        ).map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => onNavigateView(item.id)}
            className={cn(
              "flex h-7 w-full items-center gap-2 rounded-md px-2 text-sm",
              view === item.id ? "bg-primary/12" : "hover:bg-sidebar-accent"
            )}
          >
            <item.icon className={cn("size-4", item.iconClass)} />
            {item.label}
          </button>
        ))}
      </div>

      <ul role="tree" aria-label="Dossiers">
        <li role="treeitem" aria-expanded={rootOpen} aria-selected={rootActive}>
          <div
            className={cn(
              "flex h-7 cursor-default items-center gap-1 rounded-md pr-2 pl-1 text-sm font-medium select-none",
              rootActive ? "bg-primary/12" : "hover:bg-sidebar-accent",
              dropTarget === ROOT && "bg-primary/20 ring-1 ring-primary/50"
            )}
            onClick={() => onNavigate(null)}
            onContextMenu={(event) => onFolderContextMenu(event, null)}
            {...dropHandlers(ROOT, null)}
          >
            <button
              type="button"
              tabIndex={-1}
              aria-label={rootOpen ? "Réduire" : "Développer"}
              className="flex size-5 shrink-0 items-center justify-center rounded text-muted-foreground hover:text-foreground"
              onClick={(event) => {
                event.stopPropagation();
                onToggle(ROOT);
              }}
            >
              <ChevronRight className={cn("size-3.5 transition-transform", rootOpen && "rotate-90")} />
            </button>
            <HardDrive className="size-4 shrink-0 text-primary" />
            <span className="truncate">Ressources</span>
          </div>
          {rootOpen ? <ul role="group">{roots.map((folder) => renderNode(folder, 1))}</ul> : null}
        </li>
      </ul>
    </nav>
  );
}

export const TREE_ROOT_KEY = "__root__";
