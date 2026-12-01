import { forbidden, getCurrentUser, unauthorized, type CurrentUser } from "@/lib/session";

export const adminUserSelect = {
  id: true,
  email: true,
  name: true,
  role: true,
  createdAt: true,
  _count: { select: { resources: true, categories: true } },
} as const;

/** Renvoie l'admin connecté, ou la réponse d'erreur à retourner telle quelle. */
export async function requireAdmin(): Promise<
  { user: CurrentUser; error?: undefined } | { user?: undefined; error: Response }
> {
  const user = await getCurrentUser();
  if (!user) return { error: unauthorized() };
  if (user.role !== "ADMIN") return { error: forbidden() };
  return { user };
}
