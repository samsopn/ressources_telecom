"use client";

import { AppHeader } from "@/components/layout/app-header";
import { AiChat } from "@/components/ai/ai-chat";
import { ResourceFormDialog } from "@/components/resources/resource-form-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Markdown } from "@/components/ui/markdown";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { getPreviewEmbedUrl } from "@/lib/preview";
import { getAiDocumentKind } from "@/lib/ai-document-kind";
import { DocumentPreview } from "@/components/resources/document-preview";
import { getAiChatProfile, getChatSuggestions } from "@/lib/ai-chat-profile";
import { parseResourceLinks, resourceLinkLabel } from "@/lib/resource-links";
import type { ResourceDetail, ResourceWithRelations } from "@/lib/types";
import { getResourceDownloadHref, getResourceOpenHref } from "@/lib/utils";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  ArrowLeft,
  Calendar,
  ChevronDown,
  Download,
  ExternalLink,
  FileText,
  FolderKanban,
  Link2,
  Pencil,
  Sparkles,
  Star,
} from "lucide-react";
import { useState } from "react";

async function fetchResource(id: string) {
  const response = await fetch(`/api/resources/${id}`);
  if (!response.ok) throw new Error("Ressource introuvable");
  return response.json() as Promise<ResourceDetail>;
}

async function fetchRelated(id: string) {
  const response = await fetch(`/api/resources/${id}/related`);
  if (!response.ok) throw new Error("Impossible de charger les suggestions");
  return response.json() as Promise<(ResourceWithRelations & { score: number })[]>;
}


/** Nom du site d'une adresse (www. retiré). */
function hostOf(href: string) {
  try {
    return new URL(href).hostname.replace(/^www\./, "");
  } catch {
    return href;
  }
}

export function ResourceDetailPageClient() {
  const params = useParams<{ id: string }>();
  const queryClient = useQueryClient();
  const [dialogOpen, setDialogOpen] = useState(false);

  const { data: resource, isLoading } = useQuery({
    queryKey: ["resource", params.id],
    queryFn: () => fetchResource(params.id),
  });

  const { data: related = [] } = useQuery({
    queryKey: ["resource-related", params.id],
    queryFn: () => fetchRelated(params.id),
    enabled: Boolean(params.id),
  });


  const patchResource = useMutation({
    mutationFn: async (payload: Record<string, unknown>) => {
      const response = await fetch(`/api/resources/${params.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!response.ok) throw new Error("Impossible de mettre à jour");
      return response.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["resource", params.id] });
      queryClient.invalidateQueries({ queryKey: ["resources"] });
      queryClient.invalidateQueries({ queryKey: ["tags"] });
      queryClient.invalidateQueries({ queryKey: ["categories"] });
      queryClient.invalidateQueries({ queryKey: ["folders"] });
      queryClient.invalidateQueries({ queryKey: ["explorer"] });
    },
  });

  if (isLoading) {
    return <div className="px-6 py-6">Chargement...</div>;
  }

  if (!resource) {
    return <div className="px-6 py-6">Ressource introuvable</div>;
  }

  const externalHref = getResourceOpenHref(resource);
  const downloadHref = getResourceDownloadHref(resource);
  const extraLinks = parseResourceLinks(resource.links);
  // Choix proposés par « Ouvrir » : le lien principal ou le fichier, puis les autres liens
  const openChoices = [
    ...(externalHref !== "#"
      ? [
          {
            href: externalHref,
            label: resource.type === "FILE" ? resource.fileName || "Fichier" : "Lien principal",
            detail: resource.type === "FILE" ? "Fichier de la ressource" : hostOf(externalHref),
            isFile: resource.type === "FILE",
          },
        ]
      : []),
    ...extraLinks.map((link) => ({
      href: link.url,
      label: resourceLinkLabel(link),
      detail: hostOf(link.url),
      isFile: false,
    })),
  ];
  // Word et texte : aperçu préparé par le serveur ; les autres formats passent par le navigateur
  const documentKind =
    resource.type === "FILE" ? getAiDocumentKind(resource.filePath, resource.mimeType) : null;
  const hasDocumentPreview = documentKind === "word" || documentKind === "text";
  const previewUrl = hasDocumentPreview ? null : getPreviewEmbedUrl(resource);

  return (
    <>
      <AppHeader title={resource.title} description="Fiche détaillée de la ressource" />

      <div className="mx-auto max-w-4xl space-y-6 px-6 py-6">
        <Button
          variant="outline"
          size="sm"
          render={
            <Link
              href={resource.categoryId ? `/explorer?folder=${resource.categoryId}` : "/explorer"}
            />
          }
        >
          <ArrowLeft data-icon="inline-start" />
          {resource.category ? `Retour à « ${resource.category.name} »` : "Retour à l'explorateur"}
        </Button>

        <Card className="glass-card">
          <CardHeader className="flex flex-row items-start justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className="rounded-xl bg-primary/10 p-3 text-primary">
                {resource.type === "LINK" ? (
                  <Link2 className="size-5" />
                ) : (
                  <FileText className="size-5" />
                )}
              </div>
              <div>
                <CardTitle className="font-heading text-xl">{resource.title}</CardTitle>
                {resource.category ? (
                  <p className="mt-1 text-sm text-muted-foreground">{resource.category.name}</p>
                ) : null}
              </div>
            </div>
            <div className="flex gap-2">
              <Button variant="outline" size="sm" onClick={() => setDialogOpen(true)}>
                <Pencil data-icon="inline-start" />
                Modifier
              </Button>
              {downloadHref ? (
                <Button
                  variant="outline"
                  size="icon-sm"
                  title="Télécharger le fichier"
                  aria-label="Télécharger le fichier"
                  render={<a href={downloadHref} download={resource.fileName ?? ""} />}
                >
                  <Download />
                </Button>
              ) : null}
              {openChoices.length > 1 ? (
                <DropdownMenu>
                  <DropdownMenuTrigger render={<Button size="sm" />}>
                    Ouvrir
                    <ChevronDown data-icon="inline-end" />
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="w-72">
                    <DropdownMenuGroup>
                      <DropdownMenuLabel>Quel lien ouvrir ?</DropdownMenuLabel>
                      {openChoices.map((choice, index) => (
                        <div key={`${index}-${choice.href}`}>
                          {index === 1 && externalHref !== "#" ? (
                            <DropdownMenuSeparator />
                          ) : null}
                          <DropdownMenuItem
                            onClick={() => window.open(choice.href, "_blank", "noopener,noreferrer")}
                          >
                            {choice.isFile ? <FileText /> : <Link2 />}
                            <span className="min-w-0 flex-1">
                              <span className="block truncate">{choice.label}</span>
                              <span className="block truncate text-xs text-muted-foreground">
                                {choice.detail}
                              </span>
                            </span>
                            <ExternalLink className="text-muted-foreground" />
                          </DropdownMenuItem>
                        </div>
                      ))}
                    </DropdownMenuGroup>
                  </DropdownMenuContent>
                </DropdownMenu>
              ) : (
                <Button
                  size="sm"
                  render={
                    <a href={openChoices[0]?.href ?? "#"} target="_blank" rel="noreferrer" />
                  }
                >
                  Ouvrir
                  <ExternalLink data-icon="inline-end" />
                </Button>
              )}
            </div>
          </CardHeader>

          <CardContent className="space-y-6">
            {hasDocumentPreview ? (
              <div>
                <h3 className="mb-2 text-sm font-medium text-muted-foreground">Aperçu</h3>
                <DocumentPreview resourceId={resource.id} title={resource.title} />
              </div>
            ) : previewUrl ? (
              <div>
                <h3 className="mb-2 text-sm font-medium text-muted-foreground">Aperçu</h3>
                <div className="overflow-hidden rounded-xl border border-border/60 bg-muted/20">
                  <iframe
                    title={`Aperçu ${resource.title}`}
                    src={previewUrl}
                    className="h-[420px] w-full"
                  />
                </div>
              </div>
            ) : null}

            {resource.description ? (
              <div>
                <h3 className="mb-2 text-sm font-medium text-muted-foreground">Description</h3>
                <p className="text-sm leading-relaxed">{resource.description}</p>
              </div>
            ) : null}

            {extraLinks.length > 0 ? (
              <div>
                <h3 className="mb-2 text-sm font-medium text-muted-foreground">
                  {extraLinks.length > 1 ? `Autres liens (${extraLinks.length})` : "Autre lien"}
                </h3>
                <ul className="divide-y divide-border/60 overflow-hidden rounded-lg border border-border/60">
                  {extraLinks.map((link) => (
                    <li key={link.url}>
                      <a
                        href={link.url}
                        target="_blank"
                        rel="noreferrer"
                        className="flex items-center gap-3 px-3 py-2 text-sm transition-colors hover:bg-muted/60"
                      >
                        <Link2 className="size-4 shrink-0 text-primary" />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate font-medium">{resourceLinkLabel(link)}</span>
                          <span className="block truncate text-xs text-muted-foreground">{link.url}</span>
                        </span>
                        <ExternalLink className="size-4 shrink-0 text-muted-foreground" />
                      </a>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}

            <div>
              <h3 className="mb-2 text-sm font-medium text-muted-foreground">Notes personnelles</h3>
              <div className="rounded-lg bg-muted/50 p-3">
                <Markdown content={resource.notes ?? ""} />
              </div>
            </div>


            <AiChat
              key={resource.id}
              resource={{
                id: resource.id,
                title: resource.title,
                description: resource.description,
                url: resource.url,
                links: extraLinks.map((link) =>
                  link.label ? `${link.label} : ${link.url}` : link.url
                ),
                notes: resource.notes,
                filePath: resource.type === "FILE" ? resource.filePath : null,
                mimeType: resource.mimeType,
              }}
              // Suggestions adaptées au fichier : cours, config, script, données, journal…
              suggestions={getChatSuggestions(
                getAiChatProfile(resource.type === "FILE" ? resource.filePath : null, resource.mimeType)
              )}
              onSaveToNotes={async (content) => {
                const current = resource.notes?.trim();
                await patchResource.mutateAsync({
                  notes: current ? `${current}\n\n---\n\n${content}` : content,
                });
              }}
            />

            <div className="flex flex-wrap gap-2">
              {resource.tags.map(({ tag }) => (
                <Badge key={tag.id} variant="outline" className="font-mono text-xs">
                  #{tag.name}
                </Badge>
              ))}
              {resource.isFavorite ? (
                <Badge className="gap-1">
                  <Star className="size-3 fill-current" />
                  Favori
                </Badge>
              ) : null}
            </div>

            {resource.collections.length > 0 ? (
              <div>
                <h3 className="mb-2 flex items-center gap-2 text-sm font-medium text-muted-foreground">
                  <FolderKanban className="size-4" />
                  Collections
                </h3>
                <div className="flex flex-wrap gap-2">
                  {resource.collections.map(({ collection }) => (
                    <Badge
                      key={collection.id}
                      variant="secondary"
                      render={<Link href={`/collections/${collection.id}`} />}
                    >
                      {collection.name}
                    </Badge>
                  ))}
                </div>
              </div>
            ) : null}

            <div className="grid gap-3 text-sm text-muted-foreground sm:grid-cols-2">
              <div className="flex items-center gap-2">
                <Calendar className="size-4" />
                Créé le {new Date(resource.createdAt).toLocaleDateString("fr-FR")}
              </div>
              {resource.lastViewedAt ? (
                <div className="flex items-center gap-2">
                  <Calendar className="size-4" />
                  Vu le {new Date(resource.lastViewedAt).toLocaleDateString("fr-FR")}
                </div>
              ) : null}
            </div>
          </CardContent>
        </Card>

        {related.length > 0 ? (
          <Card className="glass-card">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 font-heading text-lg">
                <Sparkles className="size-4 text-primary" />
                Ressources liées
              </CardTitle>
            </CardHeader>
            <CardContent className="grid gap-3 sm:grid-cols-2">
              {related.map((item) => (
                <Link
                  key={item.id}
                  href={`/resources/${item.id}`}
                  className="rounded-xl border border-border/50 bg-muted/20 p-3 transition-colors hover:border-primary/40 hover:bg-primary/5"
                >
                  <p className="font-medium line-clamp-1">{item.title}</p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {item.category?.name ?? "Sans catégorie"} · score {item.score}
                  </p>
                </Link>
              ))}
            </CardContent>
          </Card>
        ) : null}
      </div>

      <ResourceFormDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        resource={resource}
      />
    </>
  );
}
