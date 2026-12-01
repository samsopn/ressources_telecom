export function slugify(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/** Slug suffixé pour garantir l'unicité (les noms de dossiers peuvent se répéter). */
export function uniqueSlug(value: string, fallback = "item"): string {
  const base = (slugify(value) || fallback).slice(0, 60);
  const suffix = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  return `${base}-${suffix}`;
}
