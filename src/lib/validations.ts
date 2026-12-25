import { z } from "zod";

/** Seuls les liens web sont acceptés (pas de javascript:, data:, file:…). */
export function isHttpUrl(value: string) {
  try {
    const { protocol } = new URL(value);
    return protocol === "http:" || protocol === "https:";
  } catch {
    return false;
  }
}

export const httpUrlSchema = z
  .string()
  .trim()
  .refine(isHttpUrl, "URL invalide (http:// ou https:// attendu)");

/** Liens supplémentaires d'une ressource (voir resource-links.ts). */
export const resourceLinksSchema = z
  .array(
    z.object({
      label: z.string().trim().max(100, "Nom de lien trop long").optional().default(""),
      url: z
        .string()
        .trim()
        .refine(isHttpUrl, "Lien supplémentaire invalide (http:// ou https:// attendu)"),
    })
  )
  .max(20, "20 liens supplémentaires au maximum");

export const resourceSchema = z.object({
  title: z.string().trim().min(1, "Le titre est requis").max(191, "Titre trop long"),
  description: z.string().optional(),
  type: z.enum(["LINK", "FILE"]),
  url: httpUrlSchema.optional().or(z.literal("")),
  links: resourceLinksSchema.optional(),
  filePath: z.string().optional(),
  fileName: z.string().optional(),
  fileSize: z.number().optional(),
  mimeType: z.string().optional(),
  notes: z.string().optional(),
  isFavorite: z.boolean().optional(),
  categoryId: z.string().optional().nullable(),
  tagNames: z.array(z.string().max(100, "Tag trop long")).max(50, "Trop de tags").optional(),
});

export const categorySchema = z.object({
  name: z.string().trim().min(1, "Le nom est requis").max(191, "Nom trop long"),
  // Optionnel : le serveur génère toujours un slug unique (repli si le nom n'a que des symboles)
  slug: z.string().optional(),
  icon: z.string().optional(),
  color: z.string().optional(),
  description: z.string().optional(),
  parentId: z.string().optional().nullable(),
});

export const collectionSchema = z.object({
  name: z.string().trim().min(1, "Le nom est requis").max(191, "Nom trop long"),
  // Optionnel : le serveur génère toujours un slug unique (repli si le nom n'a que des symboles)
  slug: z.string().optional(),
  description: z.string().optional(),
  color: z.string().optional(),
  icon: z.string().optional(),
});

export type ResourceInput = z.infer<typeof resourceSchema>;
export type CategoryInput = z.infer<typeof categorySchema>;
export type CollectionInput = z.infer<typeof collectionSchema>;
