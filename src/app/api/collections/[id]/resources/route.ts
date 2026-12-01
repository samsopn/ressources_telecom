import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { z } from "zod";
import { getCurrentUser, notFound, unauthorized } from "@/lib/session";

type RouteContext = {
  params: Promise<{ id: string }>;
};

const addResourceSchema = z.object({
  resourceId: z.string().min(1),
});

const updateStatusSchema = z.object({
  resourceId: z.string().min(1),
  status: z.enum(["TODO", "DOING", "DONE"]),
});

const collectionInclude = {
  resources: {
    include: {
      resource: {
        include: {
          category: true,
          tags: { include: { tag: true } },
        },
      },
    },
    orderBy: { order: "asc" as const },
  },
  _count: { select: { resources: true } },
};

async function ownedCollection(userId: string, id: string) {
  return prisma.collection.findFirst({ where: { id, userId }, select: { id: true } });
}

export async function PATCH(request: NextRequest, context: RouteContext) {
  const user = await getCurrentUser();
  if (!user) return unauthorized();
  const { id } = await context.params;
  if (!(await ownedCollection(user.id, id))) return notFound("Collection introuvable");

  try {
    const body = updateStatusSchema.parse(await request.json());

    await prisma.collectionResource.update({
      where: {
        collectionId_resourceId: {
          collectionId: id,
          resourceId: body.resourceId,
        },
      },
      data: {
        status: body.status,
        completedAt: body.status === "DONE" ? new Date() : null,
      },
    });

    const collection = await prisma.collection.findUnique({
      where: { id },
      include: collectionInclude,
    });

    return NextResponse.json(collection);
  } catch {
    return NextResponse.json({ error: "Données invalides" }, { status: 400 });
  }
}

export async function POST(request: NextRequest, context: RouteContext) {
  const user = await getCurrentUser();
  if (!user) return unauthorized();
  const { id } = await context.params;
  if (!(await ownedCollection(user.id, id))) return notFound("Collection introuvable");

  try {
    const body = await request.json();
    const { resourceId } = addResourceSchema.parse(body);

    const resource = await prisma.resource.findFirst({
      where: { id: resourceId, userId: user.id },
      select: { id: true },
    });
    if (!resource) return notFound("Ressource introuvable");

    const count = await prisma.collectionResource.count({
      where: { collectionId: id },
    });

    await prisma.collectionResource.upsert({
      where: {
        collectionId_resourceId: { collectionId: id, resourceId },
      },
      update: {},
      create: {
        collectionId: id,
        resourceId,
        order: count,
      },
    });

    const collection = await prisma.collection.findUnique({
      where: { id },
      include: collectionInclude,
    });

    return NextResponse.json(collection);
  } catch {
    return NextResponse.json({ error: "Données invalides" }, { status: 400 });
  }
}

export async function DELETE(request: NextRequest, context: RouteContext) {
  const user = await getCurrentUser();
  if (!user) return unauthorized();
  const { id } = await context.params;
  if (!(await ownedCollection(user.id, id))) return notFound("Collection introuvable");

  const resourceId = request.nextUrl.searchParams.get("resourceId");
  if (!resourceId) {
    return NextResponse.json({ error: "resourceId requis" }, { status: 400 });
  }

  await prisma.collectionResource.deleteMany({
    where: { collectionId: id, resourceId },
  });

  return NextResponse.json({ success: true });
}
