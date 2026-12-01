"use client";

import { createElement, useEffect, useRef, useState } from "react";
import { ArrowDown, ArrowUp, Star } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  formatDate,
  formatSize,
  getItemDate,
  getItemIcon,
  getItemSize,
  getItemTypeLabel,
  type ExplorerItem,
  type SortKey,
  type SortState,
  type ViewMode,
} from "@/components/explorer/explorer-utils";

export type ItemHandlers = {
  onSelect: (item: ExplorerItem, event: React.MouseEvent) => void;
  onOpen: (item: ExplorerItem) => void;
  onContextMenu: (event: React.MouseEvent, item: ExplorerItem) => void;
  onRename: (item: ExplorerItem, name: string | null) => void;
  onDragStart: (event: React.DragEvent, item: ExplorerItem) => void;
};

type ExplorerItemsProps = ItemHandlers & {
  items: ExplorerItem[];
  mode: ViewMode;
  selected: Set<string>;
  focusedKey: string | null;
  cutKeys: Set<string>;
  renamingKey: string | null;
  dropTargetKey: string | null;
  sort: SortState;
  onSort: (key: SortKey) => void;
  showLocation: boolean;
};

function RenameInput({
  initial,
  onDone,
  className,
}: {
  initial: string;
  onDone: (value: string | null) => void;
  className?: string;
}) {
  const [value, setValue] = useState(initial);
  const ref = useRef<HTMLInputElement>(null);
  const done = useRef(false);

  useEffect(() => {
    ref.current?.focus();
    ref.current?.select();
  }, []);

  function finish(result: string | null) {
    if (done.current) return;
    done.current = true;
    onDone(result);
  }

  return (
    <input
      ref={ref}
      value={value}
      aria-label="Nouveau nom"
      onChange={(event) => setValue(event.target.value)}
      onClick={(event) => event.stopPropagation()}
      onDoubleClick={(event) => event.stopPropagation()}
      onKeyDown={(event) => {
        event.stopPropagation();
        if (event.key === "Enter") finish(value);
        if (event.key === "Escape") finish(null);
      }}
      onBlur={() => finish(value)}
      className={cn(
        "w-full rounded-sm border border-primary bg-background px-1 text-sm outline-none ring-2 ring-primary/30",
        className
      )}
    />
  );
}

function ItemIcon({ item, size }: { item: ExplorerItem; size: "lg" | "sm" }) {
  const isFolder = item.kind === "folder";
  return (
    <span className="relative inline-flex shrink-0">
      {createElement(getItemIcon(item), {
        strokeWidth: size === "lg" ? 1.25 : 1.75,
        className: cn(
          size === "lg" ? "size-12" : "size-4",
          isFolder ? "fill-amber-300/70 text-amber-500" : "text-primary"
        ),
      })}
      {item.kind === "resource" && item.resource.isFavorite ? (
        <Star
          className={cn(
            "absolute fill-amber-400 text-amber-500",
            size === "lg" ? "-right-1 -bottom-0.5 size-4" : "-right-1.5 -bottom-1 size-2.5"
          )}
        />
      ) : null}
    </span>
  );
}

export function ExplorerItems(props: ExplorerItemsProps) {
  const {
    items,
    mode,
    selected,
    focusedKey,
    cutKeys,
    renamingKey,
    dropTargetKey,
    sort,
    onSort,
    showLocation,
  } = props;

  function common(item: ExplorerItem) {
    const isSelected = selected.has(item.key);
    return {
      "data-item": item.key,
      role: "option" as const,
      "aria-selected": isSelected,
      draggable: renamingKey !== item.key,
      title: item.kind === "resource" ? item.resource.description || item.name : item.name,
      onClick: (event: React.MouseEvent) => props.onSelect(item, event),
      onDoubleClick: () => props.onOpen(item),
      onContextMenu: (event: React.MouseEvent) => props.onContextMenu(event, item),
      onDragStart: (event: React.DragEvent) => props.onDragStart(event, item),
      className: cn(
        "cursor-default select-none outline-none transition-colors",
        isSelected
          ? "bg-primary/15 ring-1 ring-primary/40"
          : "hover:bg-primary/6",
        focusedKey === item.key && "ring-1 ring-primary/60",
        cutKeys.has(item.key) && "opacity-45",
        dropTargetKey === item.key && "bg-primary/25 ring-2 ring-primary"
      ),
    };
  }

  function name(item: ExplorerItem, className?: string) {
    if (renamingKey === item.key) {
      return (
        <RenameInput
          initial={item.name}
          onDone={(value) => props.onRename(item, value)}
          className={className}
        />
      );
    }
    return null;
  }

  if (mode === "icons") {
    return (
      <div role="listbox" aria-multiselectable className="grid grid-cols-[repeat(auto-fill,minmax(112px,1fr))] gap-1 p-2">
        {items.map((item) => {
          const c = common(item);
          return (
            <div {...c} key={item.key} className={cn(c.className, "flex flex-col items-center gap-1.5 rounded-md px-1.5 pt-3 pb-2")}>
              <ItemIcon item={item} size="lg" />
              {name(item, "text-center") ?? (
                <span className="line-clamp-2 w-full text-center text-xs leading-snug break-words">
                  {item.name}
                </span>
              )}
            </div>
          );
        })}
      </div>
    );
  }

  if (mode === "list") {
    return (
      <div role="listbox" aria-multiselectable className="grid grid-cols-[repeat(auto-fill,minmax(230px,1fr))] gap-x-2 p-2">
        {items.map((item) => {
          const c = common(item);
          return (
            <div {...c} key={item.key} className={cn(c.className, "flex h-7 items-center gap-2 rounded-sm px-2")}>
              <ItemIcon item={item} size="sm" />
              {name(item) ?? <span className="truncate text-sm">{item.name}</span>}
            </div>
          );
        })}
      </div>
    );
  }

  const columns: { key: SortKey | null; label: string; className: string }[] = [
    { key: "name", label: "Nom", className: "min-w-0" },
    ...(showLocation ? [{ key: null, label: "Emplacement", className: "hidden lg:block" }] : []),
    { key: "date", label: "Modifié le", className: "hidden sm:block" },
    { key: "type", label: "Type", className: "hidden md:block" },
    { key: "size", label: "Taille", className: "hidden sm:block text-right" },
  ];
  const gridTemplate = showLocation
    ? "lg:grid-cols-[minmax(0,2.4fr)_minmax(0,1.2fr)_150px_minmax(0,1fr)_80px]"
    : "";

  const rowGrid = cn(
    "grid grid-cols-[minmax(0,1fr)] gap-3 sm:grid-cols-[minmax(0,1fr)_150px_80px] md:grid-cols-[minmax(0,2.4fr)_150px_minmax(0,1fr)_80px]",
    gridTemplate
  );

  return (
    <div role="listbox" aria-multiselectable className="min-w-0 pb-2">
      <div className={cn(rowGrid, "sticky top-0 z-10 border-b border-border/70 bg-background/95 px-3 py-1.5 text-xs text-muted-foreground backdrop-blur")}>
        {columns.map((column) =>
          column.key ? (
            <button
              key={column.label}
              type="button"
              onClick={() => onSort(column.key!)}
              className={cn(
                "flex items-center gap-1 truncate text-left hover:text-foreground",
                column.className,
                column.key === "size" && "justify-end"
              )}
            >
              {column.label}
              {sort.key === column.key ? (
                sort.dir === "asc" ? <ArrowUp className="size-3" /> : <ArrowDown className="size-3" />
              ) : null}
            </button>
          ) : (
            <span key={column.label} className={column.className}>
              {column.label}
            </span>
          )
        )}
      </div>
      {items.map((item) => {
        const c = common(item);
        const size = getItemSize(item);
        return (
          <div {...c} key={item.key} className={cn(c.className, rowGrid, "mx-1 h-8 items-center rounded-sm px-2 text-sm")}>
            <span className="flex min-w-0 items-center gap-2">
              <ItemIcon item={item} size="sm" />
              {name(item) ?? <span className="truncate">{item.name}</span>}
            </span>
            {showLocation ? (
              <span className="hidden truncate text-xs text-muted-foreground lg:block">
                {item.kind === "resource" ? item.resource.category?.name ?? "Ressources" : ""}
              </span>
            ) : null}
            <span className="hidden truncate text-xs text-muted-foreground tabular-nums sm:block">
              {formatDate(getItemDate(item))}
            </span>
            <span className="hidden truncate text-xs text-muted-foreground md:block">
              {getItemTypeLabel(item)}
            </span>
            <span className="hidden text-right text-xs text-muted-foreground tabular-nums sm:block">
              {item.kind === "folder"
                ? `${item.folder._count.resources + item.folder._count.children} élt`
                : formatSize(size)}
            </span>
          </div>
        );
      })}
    </div>
  );
}
