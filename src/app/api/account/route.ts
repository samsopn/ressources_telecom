import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getCurrentUser, unauthorized } from "@/lib/session";

/** Mon compte. */
export async function GET() {
  const user = await getCurrentUser();
  if (!user) return unauthorized();
  return NextResponse.json(user);
}

const updateAccountSchema = z.object({
  name: z.string().trim().max(120).nullable(),
});

/** Modifier mon nom d'affichage. */
export async function PATCH(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return unauthorized();

  const parsed = updateAccountSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Données invalides" }, { status: 400 });

  const updated = await prisma.user.update({
    where: { id: user.id },
    data: { name: parsed.data.name || null },
    select: { id: true, email: true, name: true, role: true },
  });
  return NextResponse.json(updated);
}
