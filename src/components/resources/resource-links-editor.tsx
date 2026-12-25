"use client";

import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { MAX_RESOURCE_LINKS } from "@/lib/resource-links";

export type EditableLink = { label: string; url: string };

type ResourceLinksEditorProps = {
  links: EditableLink[];
  onChange: (links: EditableLink[]) => void;
};

/** Liste modifiable des liens supplémentaires d'une ressource (nom facultatif + adresse). */
export function ResourceLinksEditor({ links, onChange }: ResourceLinksEditorProps) {
  function update(index: number, patch: Partial<EditableLink>) {
    onChange(links.map((link, i) => (i === index ? { ...link, ...patch } : link)));
  }

  return (
    <div className="grid gap-2">
      <Label>Liens supplémentaires</Label>
      {links.length === 0 ? (
        <p className="text-xs text-muted-foreground">
          Ajoute d&apos;autres liens utiles pour cette ressource : vidéo, corrigé, documentation officielle…
        </p>
      ) : (
        <ul className="grid gap-2">
          {links.map((link, index) => (
            <li key={index} className="grid gap-2 sm:grid-cols-[minmax(0,2fr)_minmax(0,3fr)_auto]">
              <Input
                value={link.label}
                onChange={(event) => update(index, { label: event.target.value })}
                placeholder="Nom (facultatif)"
                aria-label={`Nom du lien ${index + 1}`}
                maxLength={100}
              />
              <Input
                value={link.url}
                onChange={(event) => update(index, { url: event.target.value })}
                placeholder="https://..."
                aria-label={`Adresse du lien ${index + 1}`}
                inputMode="url"
              />
              <Button
                type="button"
                variant="ghost"
                size="icon"
                title="Retirer ce lien"
                aria-label={`Retirer le lien ${index + 1}`}
                onClick={() => onChange(links.filter((_, i) => i !== index))}
              >
                <Trash2 />
              </Button>
            </li>
          ))}
        </ul>
      )}
      <div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={links.length >= MAX_RESOURCE_LINKS}
          onClick={() => onChange([...links, { label: "", url: "" }])}
        >
          <Plus data-icon="inline-start" />
          Ajouter un lien
        </Button>
      </div>
    </div>
  );
}
