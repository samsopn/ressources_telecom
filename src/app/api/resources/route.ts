import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { resourceSchema } from "@/lib/validations";
import { Prisma, ResourceType } from "@/generated/prisma/client";
import { getCurrentUser, unauthorized } from "@/lib/session";
import { syncUserTags } from "@/lib/tags";
import { canAttachFile } from "@/lib/file-access";
import { linksData } from "@/lib/resource-links-db";

const resourceInclude = {
  category: true,
  tags: { include: { tag: true } },
} satisfies Prisma.ResourceInclude;

/** Entier positif borné ; valeur par défaut si le paramètre est absent ou invalide. */
function intParam(value: string | null, fallback: number, max: number) {
  const n = Math.floor(Number(value));
  return Number.isFinite(n) && n >= 1 ? Math.min(n, max) : fallback;
}

/** Date « AAAA-MM-JJ » valide, sinon null (une date invalide faisait planter Prisma). */
function dateParam(value: string | null, endOfDay = false) {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = new Date(endOfDay ? `${value}T23:59:59.999Z` : `${value}T00:00:00.000Z`);
  return Number.isNaN(date.getTime()) ? null : date;
}

export async function GET(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return unauthorized();
  const { searchParams } = request.nextUrl;
  const q = searchParams.get("q")?.trim();
  const categoryId = searchParams.get("categoryId");
  const rawType = searchParams.get("type");
  const type: ResourceType | null = rawType === "LINK" || rawType === "FILE" ? rawType : null;
  const favorite = searchParams.get("favorite");
  const tag = searchParams.get("tag");
  const tags = searchParams.getAll("tags").flatMap((value) => value.split(",")).map((t) => t.trim()).filter(Boolean);
  const collectionId = searchParams.get("collectionId");
  const recent = searchParams.get("recent");
  const dateFrom = dateParam(searchParams.get("dateFrom"));
  const dateTo = dateParam(searchParams.get("dateTo"), true);
  const uncategorized = searchParams.get("uncategorized");
  const page = intParam(searchParams.get("page"), 1, 10_000);
  // 500 max : la page collection charge toutes les ressources pour son sélecteur
  const limit = intParam(searchParams.get("limit"), 12, 500);

  const tagFilters = [...new Set([...(tag ? [tag] : []), ...tags])];

  const where: Prisma.ResourceWhereInput = {
    userId: user.id,
    ...(categoryId ? { categoryId } : {}),
    ...(uncategorized === "true" ? { categoryId: null } : {}),
    ...(type ? { type } : {}),
    ...(favorite === "true" ? { isFavorite: true } : {}),
    ...(recent === "true" ? { lastViewedAt: { not: null } } : {}),
    ...(collectionId
      ? {
          collections: {
            some: { collectionId },
          },
        }
      : {}),
    ...(tagFilters.length
      ? {
          AND: tagFilters.map((name) => ({
            tags: {
              some: {
                tag: { name },
              },
            },
          })),
        }
      : {}),
    ...(dateFrom || dateTo
      ? {
          createdAt: {
            ...(dateFrom ? { gte: dateFrom } : {}),
            ...(dateTo ? { lte: dateTo } : {}),
          },
        }
      : {}),
    ...(q
      ? {
          OR: [
            { title: { contains: q } },
            { description: { contains: q } },
            { notes: { contains: q } },
            { url: { contains: q } },
            { fileName: { contains: q } },
          ],
        }
      : {}),
  };

  const orderBy =
    recent === "true"
      ? [{ lastViewedAt: "desc" as const }]
      : [{ isFavorite: "desc" as const }, { updatedAt: "desc" as const }];

  const [resources, total] = await Promise.all([
    prisma.resource.findMany({
      where,
      include: resourceInclude,
      orderBy,
      skip: (page - 1) * limit,
      take: limit,
    }),
    prisma.resource.count({ where }),
  ]);

  return NextResponse.json({
    resources,
    total,
    page,
    limit,
    totalPages: Math.ceil(total / limit),
  });
}

export async function POST(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return unauthorized();

  try {
    const body = await request.json();
    const data = resourceSchema.parse(body);

    if (data.categoryId) {
      const folder = await prisma.category.findFirst({
        where: { id: data.categoryId, userId: user.id },
        select: { id: true },
      });
      if (!folder) return NextResponse.json({ error: "Dossier introuvable" }, { status: 404 });
    }
    if (data.type === "FILE" && data.filePath && !(await canAttachFile(user.id, data.filePath))) {
      return NextResponse.json({ error: "Fichier non autorisé" }, { status: 403 });
    }

    const tags = await syncUserTags(user.id, data.tagNames);

    const resource = await prisma.resource.create({
      data: {
        title: data.title,
        description: data.description || null,
        type: data.type,
        url: data.type === "LINK" ? data.url || null : null,
        ...linksData(data.links),
        filePath: data.type === "FILE" ? data.filePath || null : null,
        fileName: data.type === "FILE" ? data.fileName || null : null,
        fileSize: data.type === "FILE" ? data.fileSize || null : null,
        mimeType: data.type === "FILE" ? data.mimeType || null : null,
        notes: data.notes || null,
        isFavorite: data.isFavorite ?? false,
        categoryId: data.categoryId || null,
        userId: user.id,
        tags: {
          create: tags.map((tag) => ({ tagId: tag.id })),
        },
      },
      include: resourceInclude,
    });

    return NextResponse.json(resource, { status: 201 });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: error.issues[0]?.message ?? "Données invalides" },
        { status: 400 }
      );
    }
    return NextResponse.json({ error: "Erreur serveur" }, { status: 500 });
  }
}
