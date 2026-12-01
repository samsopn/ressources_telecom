import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { emailSchema, hashPassword, passwordSchema } from "@/lib/passwords";
import { adminUserSelect as userSelect, requireAdmin } from "@/lib/admin";

const createUserSchema = z.object({
  email: emailSchema,
  name: z.string().trim().max(120).optional(),
  password: passwordSchema,
  role: z.enum(["USER", "ADMIN"]).default("USER"),
});

/** Liste des comptes (admin). */
export async function GET() {
  const { error } = await requireAdmin();
  if (error) return error;

  const users = await prisma.user.findMany({
    select: userSelect,
    orderBy: { createdAt: "asc" },
  });
  return NextResponse.json(users);
}

/** Création d'un compte par l'admin (pas d'inscription publique). */
export async function POST(request: NextRequest) {
  const { error } = await requireAdmin();
  if (error) return error;

  const parsed = createUserSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Données invalides" },
      { status: 400 }
    );
  }

  const existing = await prisma.user.findUnique({ where: { email: parsed.data.email } });
  if (existing) {
    return NextResponse.json({ error: "Un compte existe déjà avec cet email." }, { status: 409 });
  }

  const created = await prisma.user.create({
    data: {
      email: parsed.data.email,
      name: parsed.data.name || null,
      role: parsed.data.role,
      passwordHash: await hashPassword(parsed.data.password),
    },
    select: userSelect,
  });

  return NextResponse.json(created, { status: 201 });
}
