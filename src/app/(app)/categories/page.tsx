import { redirect } from "next/navigation";

/** Les catégories sont les dossiers de l'explorateur : une seule façon de les gérer. */
export default function CategoriesPage() {
  redirect("/explorer");
}
