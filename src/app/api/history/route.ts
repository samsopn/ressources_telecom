import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser, unauthorized } from "@/lib/session";

export async function GET() {
  const user = await getCurrentUser();
  if (!user) return unauthorized();

  const resources = await prisma.resource.findMany({
    where: { userId: user.id, lastViewedAt: { not: null } },
    include: {
      category: true,
      tags: { include: { tag: true } },
    },
    orderBy: { lastViewedAt: "desc" },
    take: 50,
  });

  return NextResponse.json(resources);
}
