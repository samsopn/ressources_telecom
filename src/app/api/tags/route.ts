import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser, unauthorized } from "@/lib/session";

export async function GET() {
  const user = await getCurrentUser();
  if (!user) return unauthorized();

  const tags = await prisma.tag.findMany({
    where: { userId: user.id },
    include: {
      _count: { select: { resources: true } },
    },
    orderBy: { name: "asc" },
  });

  return NextResponse.json(tags);
}
