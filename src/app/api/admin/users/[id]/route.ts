import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { adminUserSelect, requireAdmin } from "@/lib/admin";
import { hashPassword, passwordSchema } from "@/lib/passwords";
import { deleteFilesIfUnused } from "@/lib/file-cleanup";

type RouteContext = {
  params: Promise<{ id: string }>;
};

const updateUserSchema = z.object({
  name: z.string().trim().max(120).nullable().optional(),
  role: z.enum(["USER", "ADMIN"]).optional(),
  /** Nouveau mot de passe (réinitialisation par l'admin) */
  password: passwordSchema.optional(),
});

/** Modifier un compte : nom, rôle, réinitialisation du mot de passe. */
export async function PATCH(request: NextRequest, context: RouteContext) {
  const { user: admin, error } = await requireAdmin();
  if (error) return error;
  const { id } = await context.params;

  const parsed = updateUserSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Données invalides" },
      { status: 400 }
    );
  }
  const data = parsed.data;

  const target = await prisma.user.findUnique({ where: { id } });
  if (!target) return NextResponse.json({ error: "Compte introuvable" }, { status: 404 });

  // Ne jamais se retrouver sans administrateur
  if (data.role === "USER" && target.role === "ADMIN") {
    if (target.id === admin.id) {
      return NextResponse.json(
        { error: "Tu ne peux pas retirer tes propres droits d'administrateur." },
        { status: 400 }
      );
    }
    const admins = await prisma.user.count({ where: { role: "ADMIN" } });
    if (admins <= 1) {
      return NextResponse.json({ error: "Il faut au moins un administrateur." }, { status: 400 });
    }
  }

  const updated = await prisma.user.update({
    where: { id },
    data: {
      ...(data.name !== undefined ? { name: data.name || null } : {}),
      ...(data.role ? { role: data.role } : {}),
      ...(data.password ? { passwordHash: await hashPassword(data.password) } : {}),
    },
    select: adminUserSelect,
  });

  return NextResponse.json(updated);
}

/** Supprime le compte ET toutes ses données (dossiers, ressources, tags, collections). */
export async function DELETE(_request: NextRequest, context: RouteContext) {
  const { user: admin, error } = await requireAdmin();
  if (error) return error;
  const { id } = await context.params;

  if (id === admin.id) {
    return NextResponse.json({ error: "Tu ne peux pas supprimer ton propre compte." }, { status: 400 });
  }

  const target = await prisma.user.findUnique({ where: { id }, select: { id: true } });
  if (!target) return NextResponse.json({ error: "Compte introuvable" }, { status: 404 });

  const files = await prisma.resource.findMany({
    where: { userId: id, filePath: { not: null } },
    select: { filePath: true },
  });

  // Ordre explicite : MySQL refuse les cascades croisées (ressources ↔ dossiers ↔ compte)
  await prisma.$transaction([
    prisma.resource.deleteMany({ where: { userId: id } }), // + liens tags/collections en cascade
    prisma.collection.deleteMany({ where: { userId: id } }),
    prisma.tag.deleteMany({ where: { userId: id } }),
    prisma.category.updateMany({ where: { userId: id }, data: { parentId: null } }),
    prisma.category.deleteMany({ where: { userId: id } }),
    prisma.user.delete({ where: { id } }),
  ]);
  await deleteFilesIfUnused(files.map((resource) => resource.filePath));

  return NextResponse.json({ success: true });
}
