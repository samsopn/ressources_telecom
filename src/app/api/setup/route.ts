import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import {
  emailSchema,
  hashPassword,
  passwordSchema,
  verifyLegacyAdminPassword,
} from "@/lib/passwords";

const setupSchema = z.object({
  legacyPassword: z.string().min(1),
  name: z.string().trim().max(120).optional(),
  email: emailSchema,
  password: passwordSchema,
});

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** L'installation est-elle encore à faire (aucun compte) ? Public. */
export async function GET() {
  const users = await prisma.user.count();
  return NextResponse.json({ needed: users === 0 });
}

/**
 * Première installation : crée le compte administrateur et lui rattache
 * toutes les données existantes (créées avant les comptes).
 * Nécessite l'ancien mot de passe admin ; impossible dès qu'un compte existe.
 */
export async function POST(request: NextRequest) {
  const parsed = setupSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Données invalides" },
      { status: 400 }
    );
  }
  const data = parsed.data;

  if ((await prisma.user.count()) > 0) {
    return NextResponse.json({ error: "L'installation est déjà faite." }, { status: 409 });
  }

  if (!(await verifyLegacyAdminPassword(data.legacyPassword))) {
    await sleep(800);
    return NextResponse.json({ error: "Ancien mot de passe admin incorrect." }, { status: 403 });
  }

  const passwordHash = await hashPassword(data.password);

  try {
    const result = await prisma.$transaction(async (tx) => {
      // Re-vérifie dans la transaction (deux installations simultanées)
      if ((await tx.user.count()) > 0) throw new Error("ALREADY_DONE");

      const admin = await tx.user.create({
        data: {
          email: data.email,
          name: data.name || null,
          passwordHash,
          role: "ADMIN",
        },
      });

      const claim = { where: { userId: null }, data: { userId: admin.id } };
      const [categories, tags, collections, resources] = await Promise.all([
        tx.category.updateMany(claim),
        tx.tag.updateMany(claim),
        tx.collection.updateMany(claim),
        tx.resource.updateMany(claim),
      ]);

      return {
        email: admin.email,
        claimed: {
          folders: categories.count,
          tags: tags.count,
          collections: collections.count,
          resources: resources.count,
        },
      };
    });

    return NextResponse.json({ success: true, ...result }, { status: 201 });
  } catch (error) {
    if (error instanceof Error && error.message === "ALREADY_DONE") {
      return NextResponse.json({ error: "L'installation est déjà faite." }, { status: 409 });
    }
    return NextResponse.json({ error: "Installation impossible." }, { status: 500 });
  }
}
