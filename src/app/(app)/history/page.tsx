import { redirect } from "next/navigation";

/** L'historique est la vue « Récents » de l'explorateur. */
export default function HistoryPage() {
  redirect("/explorer?view=recent");
}
