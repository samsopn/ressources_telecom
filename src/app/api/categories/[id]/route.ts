import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { categorySchema } from "@/lib/validations";
import { getCurrentUser, notFound, unauthorized } from "@/lib/session";

type RouteContext = {
  params: Promise<{ id: string }>;
};

async function ownedCategory(userId: string, id: string) {
  return prisma.category.findFirst({ where: { id, userId }, select: { id: true } });
}

export async function PATCH(request: NextRequest, context: RouteContext) {
  const user = await getCurrentUser();
  if (!user) return unauthorized();
  const { id } = await context.params;
  if (!(await ownedCategory(user.id, id))) return notFound("Catégorie introuvable");

  try {
    const body = await request.json();
    const data = categorySchema.partial().parse(body);

    if (data.parentId) {
      if (data.parentId === id || !(await ownedCategory(user.id, data.parentId))) {
        return NextResponse.json({ error: "Dossier parent invalide" }, { status: 400 });
      }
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
  } catch {
    return NextResponse.json({ error: "Données invalides" }, { status: 400 });
  }
}

export async function DELETE(_request: NextRequest, context: RouteContext) {
  const user = await getCurrentUser();
  if (!user) return unauthorized();
  const { id } = await context.params;
  if (!(await ownedCategory(user.id, id))) return notFound("Catégorie introuvable");

  await prisma.category.delete({ where: { id } });
  return NextResponse.json({ success: true });
}
