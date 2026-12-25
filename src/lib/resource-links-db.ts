import { Prisma } from "@/generated/prisma/client";
import { normalizeResourceLinks } from "@/lib/resource-links";

/**
 * Champ `links` à écrire en base (côté serveur uniquement).
 * - undefined : liens inchangés (modification partielle) ;
 * - liste vide : liens effacés.
 */
export function linksData(links: ReadonlyArray<{ label?: string; url: string }> | undefined) {
  if (links === undefined) return {};
  const clean = normalizeResourceLinks(links);
  return { links: clean.length ? (clean as Prisma.InputJsonValue) : Prisma.DbNull };
}
