"use client";

import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FileDropZone } from "@/components/resources/file-drop-zone";
import { NotesEditor } from "@/components/resources/notes-editor";
import { AiAssistButtons } from "@/components/resources/ai-assist-buttons";
import { ResourceLinksEditor, type EditableLink } from "@/components/resources/resource-links-editor";
import { parseResourceLinks } from "@/lib/resource-links";
import { isHttpUrl } from "@/lib/validations";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { ResourceWithRelations } from "@/lib/types";
import { buildFolderIndex, fetchFolders, getFolderPath } from "@/lib/folders";

type ResourceFormDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  resource?: ResourceWithRelations | null;
  /** Dossier présélectionné pour une nouvelle ressource */
  defaultCategoryId?: string | null;
};

type FormState = {
  title: string;
  description: string;
  type: "LINK" | "FILE";
  url: string;
  links: EditableLink[];
  notes: string;
  categoryId: string;
  tagNames: string;
  filePath: string;
  fileName: string;
  fileSize: number;
  mimeType: string;
};

const emptyForm: FormState = {
  title: "",
  description: "",
  type: "LINK",
  url: "",
  links: [],
  notes: "",
  categoryId: "",
  tagNames: "",
  filePath: "",
  fileName: "",
  fileSize: 0,
  mimeType: "",
};

/** Message d'erreur renvoyé par l'API, sinon le message par défaut. */
async function errorMessage(response: Response, fallback: string) {
  const data = await response.json().catch(() => null);
  return typeof data?.error === "string" ? data.error : fallback;
}

/** Valeurs du formulaire : la ressource à modifier, ou un formulaire vide. */
function initialForm(
  resource: ResourceWithRelations | null | undefined,
  defaultCategoryId: string | null | undefined
): FormState {
  if (!resource) return { ...emptyForm, categoryId: defaultCategoryId ?? "" };
  return {
    title: resource.title,
    description: resource.description ?? "",
    type: resource.type,
    url: resource.url ?? "",
    links: parseResourceLinks(resource.links),
    notes: resource.notes ?? "",
    categoryId: resource.categoryId ?? "",
    tagNames: resource.tags.map(({ tag }) => tag.name).join(", "),
    filePath: resource.filePath ?? "",
    fileName: resource.fileName ?? "",
    fileSize: resource.fileSize ?? 0,
    mimeType: resource.mimeType ?? "",
  };
}

export function ResourceFormDialog({
  open,
  onOpenChange,
  resource,
  defaultCategoryId,
}: ResourceFormDialogProps) {
  const queryClient = useQueryClient();
  const [form, setForm] = useState<FormState>(() => initialForm(resource, defaultCategoryId));
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // À chaque ouverture (ou changement de ressource), le formulaire repart des bonnes valeurs.
  // Ajustement pendant le rendu plutôt qu'un useEffect : pas de rendu intermédiaire périmé.
  const sessionKey = open ? `${resource?.id ?? "new"}|${defaultCategoryId ?? ""}` : null;
  const [prevSessionKey, setPrevSessionKey] = useState<string | null>(null);
  if (sessionKey !== prevSessionKey) {
    setPrevSessionKey(sessionKey);
    if (sessionKey) {
      setForm(initialForm(resource, defaultCategoryId));
      setError(null);
    }
  }

  const { data: folders = [] } = useQuery({
    queryKey: ["folders"],
    queryFn: fetchFolders,
  });

  // Options « Dossier » avec chemin complet (Réseau › Routage › BGP)
  const folderOptions = useMemo(() => {
    const index = buildFolderIndex(folders);
    return folders
      .map((folder) => ({
        id: folder.id,
        name: folder.name,
        label: getFolderPath(index, folder.id)
          .map((item) => item.name)
          .join(" › "),
      }))
      .sort((a, b) => a.label.localeCompare(b.label, "fr", { sensitivity: "base" }));
  }, [folders]);

  const saveResource = useMutation({
    mutationFn: async () => {
      // Lignes vides ignorées ; une adresse invalide bloque l'enregistrement avec un message clair
      const links = form.links
        .map((link) => ({ label: link.label.trim(), url: link.url.trim() }))
        .filter((link) => link.url);
      const invalidIndex = links.findIndex((link) => !isHttpUrl(link.url));
      if (invalidIndex >= 0) {
        throw new Error(
          `Lien supplémentaire invalide : « ${links[invalidIndex].url} ». Il doit commencer par http:// ou https://`
        );
      }
      const filePayload =
        form.type === "FILE" && form.filePath
          ? {
              filePath: form.filePath,
              fileName: form.fileName,
              fileSize: form.fileSize,
              mimeType: form.mimeType,
            }
          : {};
      // Chaînes vides envoyées telles quelles : vider un champ l'efface bien en modification
      const payload = {
        title: form.title,
        description: form.description,
        type: form.type,
        url: form.type === "LINK" ? form.url.trim() : undefined,
        links,
        notes: form.notes,
        ...filePayload,
        categoryId: form.categoryId || null,
        tagNames: form.tagNames
          .split(",")
          .map((tag) => tag.trim())
          .filter(Boolean),
      };

      if (resource) {
        const response = await fetch(`/api/resources/${resource.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        if (!response.ok) throw new Error(await errorMessage(response, "Échec de la modification"));
        return response.json();
      }

      const response = await fetch("/api/resources", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      if (!response.ok) throw new Error(await errorMessage(response, "Échec de la création"));
      return response.json();
    },
    onSuccess: (saved: ResourceWithRelations) => {
      // La fiche ouverte affiche tout de suite la version enregistrée :
      // sinon, rouvrir « Modifier » repartait des anciennes valeurs et les réenregistrait.
      if (resource) {
        queryClient.setQueryData(["resource", resource.id], saved);
      }
      queryClient.invalidateQueries({ queryKey: ["resource"] });
      queryClient.invalidateQueries({ queryKey: ["resource-related"] });
      queryClient.invalidateQueries({ queryKey: ["resource-preview"] });
      queryClient.invalidateQueries({ queryKey: ["collection"] });
      queryClient.invalidateQueries({ queryKey: ["resources"] });
      queryClient.invalidateQueries({ queryKey: ["stats"] });
      queryClient.invalidateQueries({ queryKey: ["categories"] });
      queryClient.invalidateQueries({ queryKey: ["folders"] });
      queryClient.invalidateQueries({ queryKey: ["explorer"] });
      queryClient.invalidateQueries({ queryKey: ["tags"] });
      queryClient.invalidateQueries({ queryKey: ["collections"] });
      queryClient.invalidateQueries({ queryKey: ["history"] });
      onOpenChange(false);
    },
    onError: (err) =>
      setError(err instanceof Error ? err.message : "Impossible d'enregistrer la ressource."),
  });

  async function handleFileUpload(file: File) {
    setUploading(true);
    setError(null);

    try {
      const { uploadResourceFile } = await import("@/lib/client-upload");
      const data = await uploadResourceFile(file);

      setForm((current) => ({
        ...current,
        type: "FILE",
        title: current.title || file.name,
        filePath: data.filePath,
        fileName: data.fileName,
        fileSize: data.fileSize,
        mimeType: data.mimeType,
      }));
    } catch (error) {
      setError(
        error instanceof Error
          ? error.message
          : "Impossible d'uploader le fichier."
      );
    } finally {
      setUploading(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[min(90vh,920px)] max-w-2xl flex-col gap-0 overflow-hidden p-0 sm:max-w-2xl">
        <DialogHeader className="shrink-0 border-b border-border/60 px-4 pt-4 pb-3 pr-12">
          <DialogTitle>{resource ? "Modifier la ressource" : "Ajouter une ressource"}</DialogTitle>
          <DialogDescription>
            Centralise un lien web ou un fichier pour ton hub réseau & télécom.
          </DialogDescription>
        </DialogHeader>

        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4">
          <div className="grid gap-4">
            <div className="grid gap-2">
              <Label htmlFor="title">Titre</Label>
              <Input
                id="title"
                value={form.title}
                onChange={(event) => setForm({ ...form, title: event.target.value })}
                placeholder="Ex: Guide BGP avancé"
              />
            </div>

            <div className="grid gap-2">
              <Label htmlFor="description">Description</Label>
              <Textarea
                id="description"
                value={form.description}
                onChange={(event) => setForm({ ...form, description: event.target.value })}
                placeholder="Résumé rapide de la ressource"
                rows={3}
              />
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="grid gap-2">
                <Label>Type</Label>
                <Select
                  value={form.type}
                  onValueChange={(value) =>
                    setForm({ ...form, type: value as "LINK" | "FILE" })
                  }
                >
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="LINK">Lien web</SelectItem>
                    <SelectItem value="FILE">Fichier</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="grid gap-2">
                <Label htmlFor="categoryId">Dossier</Label>
                <select
                  id="categoryId"
                  value={form.categoryId}
                  onChange={(event) =>
                    setForm({ ...form, categoryId: event.target.value })
                  }
                  className="flex h-9 w-full rounded-lg border border-input bg-transparent px-3 py-1 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30"
                >
                  <option value="">Racine (aucun dossier)</option>
                  {folderOptions.map((folder) => (
                    <option key={folder.id} value={folder.id}>
                      {folder.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {form.type === "LINK" ? (
              <div className="grid gap-2">
                <Label htmlFor="url">URL</Label>
                <Input
                  id="url"
                  value={form.url}
                  onChange={(event) => setForm({ ...form, url: event.target.value })}
                  placeholder="https://..."
                />
              </div>
            ) : (
              <div className="grid gap-2">
                <Label>Fichier</Label>
                <FileDropZone
                  fileName={form.fileName}
                  uploading={uploading}
                  onFileSelect={(file) => void handleFileUpload(file)}
                />
              </div>
            )}

            <ResourceLinksEditor
              links={form.links}
              onChange={(links) => setForm((current) => ({ ...current, links }))}
            />

            <div className="grid gap-2">
              <Label htmlFor="tags">Tags (séparés par des virgules)</Label>
              <Input
                id="tags"
                value={form.tagNames}
                onChange={(event) => setForm({ ...form, tagNames: event.target.value })}
                placeholder="BGP, MPLS, CCNP"
              />
            </div>

            <div className="grid gap-2">
              <Label>Notes personnelles</Label>
              <NotesEditor
                value={form.notes}
                onChange={(notes) => setForm({ ...form, notes })}
                rows={4}
              />
            </div>

            <AiAssistButtons
              title={form.title}
              description={form.description}
              url={form.url}
              notes={form.notes}
              filePath={form.type === "FILE" ? form.filePath : null}
              mimeType={form.mimeType}
              categoryNames={folderOptions.map((folder) => folder.name)}
              onApplySuggest={({ categoryName, tags, description }) => {
                const matchedCategory = folderOptions.find(
                  (folder) =>
                    folder.name.toLowerCase() ===
                    (categoryName ?? "").toLowerCase()
                );
                setForm((current) => ({
                  ...current,
                  categoryId: matchedCategory?.id ?? current.categoryId,
                  tagNames: tags.length
                    ? tags.join(", ")
                    : current.tagNames,
                  description: description || current.description,
                }));
              }}
              onApplyNotes={(notes) => setForm((current) => ({ ...current, notes }))}
            />

            {error ? <p className="text-sm text-destructive">{error}</p> : null}
          </div>
        </div>

        <DialogFooter className="mx-0 mb-0 shrink-0 rounded-none border-t bg-muted/50 p-4 sm:justify-end">
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Annuler
          </Button>
          <Button
            onClick={() => saveResource.mutate()}
            disabled={!form.title || saveResource.isPending || uploading}
          >
            {saveResource.isPending ? "Enregistrement..." : "Enregistrer"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
