import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { categorySchema } from "@/lib/validations";
import { getCurrentUser, notFound, unauthorized } from "@/lib/session";
import { checkFolderParent, findOwnedFolder } from "@/lib/folder-tree";

type RouteContext = {
  params: Promise<{ id: string }>;
};

export async function PATCH(request: NextRequest, context: RouteContext) {
  const user = await getCurrentUser();
  if (!user) return unauthorized();
  const { id } = await context.params;
  if (!(await findOwnedFolder(user.id, id))) return notFound("Catégorie introuvable");

  const parsed = categorySchema.partial().safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Données invalides" },
      { status: 400 }
    );
  }
  const data = parsed.data;

  // Refuse aussi les cycles (dossier rangé dans un de ses sous-dossiers)
  if (data.parentId) {
    const problem = await checkFolderParent(user.id, id, data.parentId);
    if (problem) return NextResponse.json({ error: problem }, { status: 400 });
  }

  const category = await prisma.category.update({
    where: { id },
    data: {
      ...(data.name !== undefined ? { name: data.name } : {}),
      ...(data.icon !== undefined ? { icon: data.icon } : {}),
      ...(data.color !== undefined ? { color: data.color } : {}),
      ...(data.description !== undefined ? { description: data.description } : {}),
      ...(data.parentId !== undefined ? { parentId: data.parentId || null } : {}),
    },
  });

  return NextResponse.json(category);
}

export async function DELETE(_request: NextRequest, context: RouteContext) {
  const user = await getCurrentUser();
  if (!user) return unauthorized();
  const { id } = await context.params;
  if (!(await findOwnedFolder(user.id, id))) return notFound("Catégorie introuvable");

  // Les sous-dossiers remontent à la racine, les ressources passent « sans dossier »
  await prisma.category.delete({ where: { id } });
  return NextResponse.json({ success: true });
}
