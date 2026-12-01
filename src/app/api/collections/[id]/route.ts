import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { collectionSchema } from "@/lib/validations";
import { getCurrentUser, notFound, unauthorized } from "@/lib/session";

type RouteContext = {
  params: Promise<{ id: string }>;
};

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

export async function GET(_request: NextRequest, context: RouteContext) {
  const user = await getCurrentUser();
  if (!user) return unauthorized();
  const { id } = await context.params;

  const collection = await prisma.collection.findFirst({
    where: { id, userId: user.id },
    include: collectionInclude,
  });

  if (!collection) return notFound("Collection introuvable");
  return NextResponse.json(collection);
}

export async function PATCH(request: NextRequest, context: RouteContext) {
  const user = await getCurrentUser();
  if (!user) return unauthorized();
  const { id } = await context.params;
  if (!(await ownedCollection(user.id, id))) return notFound("Collection introuvable");

  try {
    const body = await request.json();
    // Le slug n'est pas modifiable (unicité par utilisateur gérée à la création)
    const { slug: _slug, ...data } = collectionSchema.partial().parse(body);
    void _slug;

    const collection = await prisma.collection.update({
      where: { id },
      data,
      include: collectionInclude,
    });

    return NextResponse.json(collection);
  } catch {
    return NextResponse.json({ error: "Données invalides" }, { status: 400 });
  }
}

export async function DELETE(_request: NextRequest, context: RouteContext) {
  const user = await getCurrentUser();
  if (!user) return unauthorized();
  const { id } = await context.params;
  if (!(await ownedCollection(user.id, id))) return notFound("Collection introuvable");

  await prisma.collection.delete({ where: { id } });
  return NextResponse.json({ success: true });
}
