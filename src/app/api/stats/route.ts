import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser, unauthorized } from "@/lib/session";

export async function GET() {
  const user = await getCurrentUser();
  if (!user) return unauthorized();
  const mine = { userId: user.id };

  const [totalResources, favoriteResources, totalCategories, totalTags, recentResources] =
    await Promise.all([
      prisma.resource.count({ where: mine }),
      prisma.resource.count({ where: { ...mine, isFavorite: true } }),
      prisma.category.count({ where: mine }),
      prisma.tag.count({ where: mine }),
      prisma.resource.findMany({
        where: mine,
        take: 5,
        orderBy: { updatedAt: "desc" },
        include: {
          category: true,
          tags: { include: { tag: true } },
        },
      }),
    ]);

  const resourcesByType = await prisma.resource.groupBy({
    by: ["type"],
    where: mine,
    _count: { _all: true },
  });

  return NextResponse.json({
    totalResources,
    favoriteResources,
    totalCategories,
    totalTags,
    recentResources,
    resourcesByType,
  });
}
