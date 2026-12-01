import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { collectionSchema } from "@/lib/validations";
import { uniqueSlug } from "@/lib/slugify";
import { getCurrentUser, unauthorized } from "@/lib/session";

export async function GET() {
  const user = await getCurrentUser();
  if (!user) return unauthorized();

  const collections = await prisma.collection.findMany({
    where: { userId: user.id },
    include: {
      _count: { select: { resources: true } },
    },
    orderBy: { name: "asc" },
  });

  return NextResponse.json(collections);
}

export async function POST(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return unauthorized();

  try {
    const body = await request.json();
    const data = collectionSchema.parse(body);

    const collection = await prisma.collection.create({
      data: {
        name: data.name,
        slug: uniqueSlug(data.slug || data.name, "collection"),
        description: data.description,
        color: data.color,
        icon: data.icon,
        userId: user.id,
      },
      include: {
        _count: { select: { resources: true } },
      },
    });

    return NextResponse.json(collection, { status: 201 });
  } catch {
    return NextResponse.json({ error: "Données invalides" }, { status: 400 });
  }
}
