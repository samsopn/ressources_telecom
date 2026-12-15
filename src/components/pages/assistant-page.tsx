"use client";

import dynamic from "next/dynamic";
import { AppHeader } from "@/components/layout/app-header";

// Rendu côté client uniquement : l'historique est lu depuis le navigateur
const AiChat = dynamic(() => import("@/components/ai/ai-chat").then((m) => m.AiChat), {
  ssr: false,
  loading: () => <div className="h-[calc(100dvh-14rem)] animate-shimmer rounded-xl" />,
});

export function AssistantPageClient() {
  return (
    <>
      <AppHeader
        title="Assistant IA"
        description="Discute avec l'IA de réseaux, de télécoms et de tes révisions."
      />
      <div className="mx-auto w-full max-w-3xl flex-1 px-4 py-6 sm:px-6">
        <AiChat
          heightClassName="h-[calc(100dvh-20rem)] min-h-80"
          suggestions={[
            "Explique-moi OSPF simplement",
            "Différence entre BGP et OSPF ?",
            "Comment fonctionne MPLS ?",
            "Prépare-moi un quiz CCNA de 5 questions",
            "C'est quoi la transformée de Fourier en télécom ?",
          ]}
        />
        <p className="mt-3 text-center text-xs text-muted-foreground">
          Pour discuter d&apos;un document précis, ouvre sa fiche : le chat y lit le PDF, le document Word ou le fichier texte.
        </p>
      </div>
    </>
  );
}
