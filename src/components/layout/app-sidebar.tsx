"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { useSession } from "next-auth/react";
import {
  ChevronDown,
  Clock,
  FolderKanban,
  FolderTree,
  LayoutDashboard,
  Library,
  MessagesSquare,
  Settings,
  ShieldCheck,
  Star,
  Tag as TagIcon,
} from "lucide-react";
import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { useSidebar } from "@/providers/sidebar-provider";
import type { CollectionWithCount, TagWithCount } from "@/lib/types";

type NavItem = {
  href: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
};

/* Navigation rangée par usage : chaque page n'apparaît qu'une fois */
const organizeNav: NavItem[] = [
  { href: "/explorer", label: "Explorateur", icon: FolderTree },
  { href: "/explorer?view=favorites", label: "Favoris", icon: Star },
  { href: "/explorer?view=recent", label: "Récents", icon: Clock },
];

const studyNav: NavItem[] = [
  { href: "/assistant", label: "Assistant IA", icon: MessagesSquare },
  { href: "/resources", label: "Recherche avancée", icon: Library },
];

const EXPLORER_VIEWS = ["favorites", "recent"];

async function fetchTags() {
  const response = await fetch("/api/tags");
  if (!response.ok) throw new Error("Impossible de charger les tags");
  return response.json() as Promise<TagWithCount[]>;
}

async function fetchCollections() {
  const response = await fetch("/api/collections");
  if (!response.ok) throw new Error("Impossible de charger les collections");
  return response.json() as Promise<CollectionWithCount[]>;
}

/** Lien est-il la page courante ? (gère les vues ?view= de l'explorateur) */
function useIsActive() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const view = searchParams.get("view");

  return (href: string) => {
    const [path, query] = href.split("?");
    if (path === "/") return pathname === "/";
    if (path === "/explorer") {
      if (pathname !== "/explorer") return false;
      const hrefView = new URLSearchParams(query).get("view");
      return hrefView ? view === hrefView : !EXPLORER_VIEWS.includes(view ?? "");
    }
    if (path === "/resources") return pathname === "/resources" && !searchParams.get("tag");
    return pathname === path || pathname.startsWith(`${path}/`);
  };
}

function NavLink({
  item,
  isActive,
  collapsed,
  onNavigate,
  trailing,
}: {
  item: NavItem;
  isActive: boolean;
  collapsed?: boolean;
  onNavigate?: () => void;
  trailing?: React.ReactNode;
}) {
  const Icon = item.icon;
  return (
    <div className="flex items-center">
      <Link
        href={item.href}
        onClick={onNavigate}
        title={collapsed ? item.label : undefined}
        aria-current={isActive ? "page" : undefined}
        className={cn(
          "group flex min-w-0 flex-1 items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors",
          collapsed && "justify-center px-2",
          isActive
            ? "bg-primary/10 text-primary"
            : "text-sidebar-foreground/80 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
        )}
      >
        <Icon
          className={cn(
            "size-4 shrink-0",
            isActive ? "text-primary" : "text-muted-foreground group-hover:text-foreground"
          )}
        />
        {!collapsed ? <span className="truncate">{item.label}</span> : null}
      </Link>
      {!collapsed ? trailing : null}
    </div>
  );
}

/** Titre de section ; en mode réduit, simple trait de séparation. */
function SectionTitle({ label, collapsed }: { label: string; collapsed?: boolean }) {
  if (collapsed) return <div className="mx-2 mb-2 border-t border-sidebar-border" />;
  return (
    <p className="mb-1.5 px-3 text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">
      {label}
    </p>
  );
}

function ToggleButton({
  open,
  onClick,
  label,
}: {
  open: boolean;
  onClick: () => void;
  label: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-expanded={open}
      aria-label={open ? `Masquer ${label}` : `Afficher ${label}`}
      className="flex size-8 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-sidebar-accent hover:text-foreground"
    >
      <ChevronDown
        className={cn("size-3.5 transition-transform duration-200", !open && "-rotate-90")}
      />
    </button>
  );
}

type SidebarNavProps = {
  collapsed?: boolean;
  onNavigate?: () => void;
};

/** Pages de travail : Dashboard, Organiser, Étudier. */
export function SidebarNav({ collapsed = false, onNavigate }: SidebarNavProps) {
  const isActive = useIsActive();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const activeTag = searchParams.get("tag");
  const [collectionsOpen, setCollectionsOpen] = useState(true);
  const [tagsOpen, setTagsOpen] = useState(false);

  const { data: collections = [] } = useQuery({
    queryKey: ["collections"],
    queryFn: fetchCollections,
  });

  const { data: tags = [] } = useQuery({
    queryKey: ["tags"],
    queryFn: fetchTags,
  });

  const link = (item: NavItem, trailing?: React.ReactNode) => (
    <NavLink
      key={item.href}
      item={item}
      isActive={isActive(item.href)}
      collapsed={collapsed}
      onNavigate={onNavigate}
      trailing={trailing}
    />
  );

  return (
    <nav aria-label="Navigation principale" className="space-y-5">
      <div className="space-y-0.5">
        {link({ href: "/", label: "Dashboard", icon: LayoutDashboard })}
      </div>

      <div className="space-y-0.5">
        <SectionTitle label="Organiser" collapsed={collapsed} />
        {organizeNav.map((item) => link(item))}

        {link(
          { href: "/collections", label: "Collections", icon: FolderKanban },
          collections.length ? (
            <ToggleButton
              open={collectionsOpen}
              onClick={() => setCollectionsOpen((open) => !open)}
              label="les collections"
            />
          ) : null
        )}
        {!collapsed && collectionsOpen && collections.length ? (
          <div className="ml-5 space-y-0.5 border-l border-sidebar-border pl-2">
            {collections.map((collection) => {
              const active = pathname === `/collections/${collection.id}`;
              return (
                <Link
                  key={collection.id}
                  href={`/collections/${collection.id}`}
                  onClick={onNavigate}
                  className={cn(
                    "flex items-center justify-between gap-2 rounded-md px-2.5 py-1.5 text-[13px] transition-colors",
                    active
                      ? "bg-primary/10 text-primary"
                      : "text-sidebar-foreground/75 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
                  )}
                >
                  <span className="truncate">{collection.name}</span>
                  <Badge variant="secondary" className="shrink-0 text-[10px] tabular-nums">
                    {collection._count.resources}
                  </Badge>
                </Link>
              );
            })}
          </div>
        ) : null}

        {!collapsed ? (
          <>
            <button
              type="button"
              onClick={() => setTagsOpen((open) => !open)}
              aria-expanded={tagsOpen}
              className="group flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium text-sidebar-foreground/80 transition-colors hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
            >
              <TagIcon className="size-4 shrink-0 text-muted-foreground group-hover:text-foreground" />
              <span className="flex-1 text-left">Tags</span>
              <ChevronDown
                className={cn(
                  "size-3.5 text-muted-foreground transition-transform duration-200",
                  !tagsOpen && "-rotate-90"
                )}
              />
            </button>
            {tagsOpen ? (
              <div className="flex flex-wrap gap-1.5 px-3 pt-1 pb-1">
                {tags.length === 0 ? (
                  <p className="text-xs text-muted-foreground">Aucun tag pour l&apos;instant.</p>
                ) : null}
                {tags.map((tag) => {
                  const active = pathname === "/resources" && activeTag === tag.name;
                  return (
                    <Link
                      key={tag.id}
                      href={`/resources?tag=${encodeURIComponent(tag.name)}`}
                      onClick={onNavigate}
                    >
                      <Badge
                        variant="outline"
                        className={cn(
                          "cursor-pointer text-[11px] transition-colors",
                          active
                            ? "border-primary bg-primary/10 text-primary"
                            : "hover:border-primary/30 hover:bg-primary/5"
                        )}
                      >
                        {tag.name}
                      </Badge>
                    </Link>
                  );
                })}
              </div>
            ) : null}
          </>
        ) : null}
      </div>

      <div className="space-y-0.5">
        <SectionTitle label="Étudier" collapsed={collapsed} />
        {studyNav.map((item) => link(item))}
      </div>
    </nav>
  );
}

/** Réglages, séparés des pages de travail : Paramètres et, pour les admins, Comptes. */
export function SidebarSettingsNav({ collapsed = false, onNavigate }: SidebarNavProps) {
  const pathname = usePathname();
  const { data: session } = useSession();
  const items: NavItem[] = [
    { href: "/settings", label: "Paramètres", icon: Settings },
    ...(session?.user?.role === "ADMIN"
      ? [{ href: "/admin", label: "Comptes", icon: ShieldCheck }]
      : []),
  ];

  return (
    <nav aria-label="Réglages" className="space-y-0.5">
      {items.map((item) => (
        <NavLink
          key={item.href}
          item={item}
          isActive={pathname === item.href || pathname.startsWith(`${item.href}/`)}
          collapsed={collapsed}
          onNavigate={onNavigate}
        />
      ))}
    </nav>
  );
}

export function AppSidebar() {
  const { collapsed } = useSidebar();

  return (
    <aside
      className={cn(
        "app-nav flex h-full shrink-0 flex-col border-r border-sidebar-border bg-sidebar transition-all duration-300",
        collapsed ? "w-[68px]" : "w-64"
      )}
    >
      <div className="shrink-0 border-b border-sidebar-border px-4 py-5">
        <div className={cn("flex items-center gap-3", collapsed && "justify-center")}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/logo.png"
            alt="Ressources Telecom"
            className="size-9 shrink-0 rounded-lg object-cover ring-1 ring-sidebar-border"
          />
          {!collapsed ? (
            <div className="min-w-0 animate-fade-in">
              <p className="truncate font-heading text-sm font-semibold">Ressources Telecom</p>
              <p className="truncate text-xs text-muted-foreground">Hub réseau & télécom</p>
            </div>
          ) : null}
        </div>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-3 py-4">
        <SidebarNav collapsed={collapsed} />
      </div>
      <div className="shrink-0 border-t border-sidebar-border px-3 py-2">
        <SidebarSettingsNav collapsed={collapsed} />
      </div>
      <SidebarAccount collapsed={collapsed} />
    </aside>
  );
}

/** Compte connecté, en bas de la barre (lien vers Paramètres). */
function SidebarAccount({ collapsed }: { collapsed: boolean }) {
  const { data: session } = useSession();
  const user = session?.user;
  if (!user) return null;
  const label = user.name || user.email || "Mon compte";

  return (
    <Link
      href="/settings"
      title={collapsed ? label : "Mon compte"}
      className={cn(
        "flex shrink-0 items-center gap-2.5 border-t border-sidebar-border px-4 py-3 hover:bg-sidebar-accent",
        collapsed && "justify-center px-2"
      )}
    >
      <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary/20 text-sm font-semibold text-primary">
        {label.slice(0, 1).toUpperCase()}
      </span>
      {!collapsed ? (
        <span className="min-w-0">
          <span className="block truncate text-sm font-medium">{label}</span>
          <span className="block truncate text-xs text-muted-foreground">
            {user.role === "ADMIN" ? "Administrateur" : user.email}
          </span>
        </span>
      ) : null}
    </Link>
  );
}
