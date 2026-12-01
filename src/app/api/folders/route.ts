import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { uniqueSlug } from "@/lib/slugify";
import { getCurrentUser, notFound, unauthorized } from "@/lib/session";

const createFolderSchema = z.object({
  name: z.string().trim().min(1, "Le nom est requis").max(120),
  parentId: z.string().nullable().optional(),
});

const folderSelect = {
  id: true,
  name: true,
  parentId: true,
  icon: true,
  color: true,
  updatedAt: true,
  _count: { select: { resources: true, children: true } },
} as const;

/** Liste à plat de tous les dossiers (catégories) de l'utilisateur, toutes profondeurs. */
export async function GET() {
  const user = await getCurrentUser();
  if (!user) return unauthorized();

  const folders = await prisma.category.findMany({
    where: { userId: user.id },
    select: folderSelect,
    orderBy: { name: "asc" },
  });

  return NextResponse.json(folders);
}

export async function POST(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return unauthorized();

  try {
    const data = createFolderSchema.parse(await request.json());

    if (data.parentId) {
      const parent = await prisma.category.findFirst({
        where: { id: data.parentId, userId: user.id },
        select: { id: true },
      });
      if (!parent) return notFound("Dossier parent introuvable");
    }

    const folder = await prisma.category.create({
      data: {
        name: data.name,
        slug: uniqueSlug(data.name, "dossier"),
        parentId: data.parentId || null,
        userId: user.id,
      },
      select: folderSelect,
    });

    return NextResponse.json(folder, { status: 201 });
  } catch {
    return NextResponse.json({ error: "Données invalides" }, { status: 400 });
  }
}
