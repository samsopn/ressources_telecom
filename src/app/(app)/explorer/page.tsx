import { Suspense } from "react";
import { ExplorerPageClient } from "@/components/explorer/explorer-page";

export default function ExplorerPage() {
  return (
    <Suspense fallback={<div className="px-6 py-6">Chargement...</div>}>
      <ExplorerPageClient />
    </Suspense>
  );
}
