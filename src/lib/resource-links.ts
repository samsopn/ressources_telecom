import { isHttpUrl } from "@/lib/validations";

/** Lien supplémentaire d'une ressource (en plus du lien principal ou du fichier). */
export type ResourceLink = { label: string; url: string };

/** Nombre maximal de liens supplémentaires par ressource. */
export const MAX_RESOURCE_LINKS = 20;
const MAX_LABEL_LENGTH = 100;

/** Liens propres : sans doublon, sans retour à la ligne, dans l'ordre saisi. */
export function normalizeResourceLinks(links: ReadonlyArray<{ label?: string; url: string }>): ResourceLink[] {
  const seen = new Set<string>();
  const result: ResourceLink[] = [];
  for (const link of links) {
    const url = link.url.trim();
    if (!url || seen.has(url)) continue;
    seen.add(url);
    result.push({ label: (link.label ?? "").replace(/\s+/g, " ").trim().slice(0, MAX_LABEL_LENGTH), url });
  }
  return result.slice(0, MAX_RESOURCE_LINKS);
}

/**
 * Lit la colonne JSON `links` d'une ressource sans jamais lever d'erreur :
 * toute valeur inattendue ou tout lien non web (javascript:, data:…) est ignoré.
 */
export function parseResourceLinks(value: unknown): ResourceLink[] {
  if (!Array.isArray(value)) return [];
  const links: { label: string; url: string }[] = [];
  for (const item of value) {
    if (!item || typeof item !== "object") continue;
    const { label, url } = item as { label?: unknown; url?: unknown };
    if (typeof url !== "string" || !isHttpUrl(url.trim())) continue;
    links.push({ label: typeof label === "string" ? label : "", url });
  }
  return normalizeResourceLinks(links);
}

/** Nom affiché d'un lien : son nom, sinon le site (www. retiré), sinon l'adresse. */
export function resourceLinkLabel(link: ResourceLink) {
  if (link.label) return link.label;
  try {
    return new URL(link.url).hostname.replace(/^www\./, "");
  } catch {
    return link.url;
  }
}
