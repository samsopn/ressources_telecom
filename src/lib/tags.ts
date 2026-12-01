import { prisma } from "@/lib/prisma";

/** Crée au besoin les tags de l'utilisateur et les renvoie (noms dédoublonnés). */
export async function syncUserTags(userId: string, tagNames: string[] = []) {
  const uniqueNames = [...new Set(tagNames.map((name) => name.trim()).filter(Boolean))];
  return Promise.all(
    uniqueNames.map((name) =>
      prisma.tag.upsert({
        where: { userId_name: { userId, name } },
        update: {},
        create: { name, userId },
      })
    )
  );
}
