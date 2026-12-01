import bcrypt from "bcryptjs";
import { z } from "zod";

export const passwordSchema = z
  .string()
  .min(8, "8 caractères minimum")
  .max(200, "Mot de passe trop long");

export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .email("Email invalide")
  .max(191);

export function hashPassword(password: string) {
  return bcrypt.hash(password, 11);
}

export function verifyPassword(password: string, hash: string) {
  return bcrypt.compare(password, hash);
}

/**
 * Mot de passe de l'ancienne connexion unique (variables AUTH_PASSWORD / AUTH_PASSWORD_HASH).
 * Sert uniquement à prouver qu'on est le propriétaire lors de la première installation.
 * En production, l'une des variables doit être définie (pas de valeur par défaut).
 */
export async function verifyLegacyAdminPassword(password: string) {
  const hash = process.env.AUTH_PASSWORD_HASH?.trim();
  if (hash) return bcrypt.compare(password, hash);

  const plain = process.env.AUTH_PASSWORD;
  if (plain) return password === plain;

  return process.env.NODE_ENV !== "production" && password === "admin";
}
