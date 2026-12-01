import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { categorySchema } from "@/lib/validations";
import { uniqueSlug } from "@/lib/slugify";
import { getCurrentUser, notFound, unauthorized } from "@/lib/session";

export async function GET() {
  const user = await getCurrentUser();
  if (!user) return unauthorized();

  const categories = await prisma.category.findMany({
    include: {
      _count: { select: { resources: true } },
      children: {
        include: {
          _count: { select: { resources: true } },
        },
      },
    },
    where: { parentId: null, userId: user.id },
    orderBy: { name: "asc" },
  });

  return NextResponse.json(categories);
}

export async function POST(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return unauthorized();

  try {
    const body = await request.json();
    const data = categorySchema.parse(body);

    if (data.parentId) {
      const parent = await prisma.category.findFirst({
        where: { id: data.parentId, userId: user.id },
        select: { id: true },
      });
      if (!parent) return notFound("Dossier parent introuvable");
    }

    const category = await prisma.category.create({
      data: {
        name: data.name,
        // Slug unique par utilisateur : on suffixe pour éviter les collisions
        slug: uniqueSlug(data.slug || data.name, "categorie"),
        icon: data.icon,
        color: data.color,
        description: data.description,
        parentId: data.parentId || null,
        userId: user.id,
      },
    });

    return NextResponse.json(category, { status: 201 });
  } catch {
    return NextResponse.json({ error: "Données invalides" }, { status: 400 });
  }
}
