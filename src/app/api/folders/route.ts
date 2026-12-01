import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { uniqueSlug } from "@/lib/slugify";

const createFolderSchema = z.object({
  name: z.string().trim().min(1, "Le nom est requis").max(120),
  parentId: z.string().nullable().optional(),
});

/** Liste à plat de tous les dossiers (catégories), toutes profondeurs. */
export async function GET() {
  const folders = await prisma.category.findMany({
    select: {
      id: true,
      name: true,
      parentId: true,
      icon: true,
      color: true,
      updatedAt: true,
      _count: { select: { resources: true, children: true } },
    },
    orderBy: { name: "asc" },
  });

  return NextResponse.json(folders);
}

export async function POST(request: NextRequest) {
  try {
    const data = createFolderSchema.parse(await request.json());

    if (data.parentId) {
      const parent = await prisma.category.findUnique({ where: { id: data.parentId } });
      if (!parent) {
        return NextResponse.json({ error: "Dossier parent introuvable" }, { status: 404 });
      }
    }

    const folder = await prisma.category.create({
      data: {
        name: data.name,
        slug: uniqueSlug(data.name, "dossier"),
        parentId: data.parentId || null,
      },
      select: {
        id: true,
        name: true,
        parentId: true,
        icon: true,
        color: true,
        updatedAt: true,
        _count: { select: { resources: true, children: true } },
      },
    });

    return NextResponse.json(folder, { status: 201 });
  } catch {
    return NextResponse.json({ error: "Données invalides" }, { status: 400 });
  }
}
