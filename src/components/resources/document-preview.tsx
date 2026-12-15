"use client";

import { useQuery } from "@tanstack/react-query";
import { Markdown } from "@/components/ui/markdown";

type DocumentPreviewData =
  | { status: "ok"; format: "html"; content: string }
  | { status: "ok"; format: "markdown" | "text"; content: string; extension: string; truncated: boolean }
  | { status: "none" }
  | { status: "too-large"; bytes: number; limit: number }
  | { status: "error"; message: string };

async function fetchPreview(resourceId: string) {
  const response = await fetch(`/api/resources/${resourceId}/preview`);
  const data = await response.json().catch(() => null);
  if (!response.ok || !data) throw new Error(data?.error ?? "Aperçu indisponible");
  return data as DocumentPreviewData;
}

function formatMegabytes(bytes: number) {
  return `${(bytes / 1024 / 1024).toFixed(1).replace(".", ",")} Mo`;
}

/**
 * Page autonome pour le document Word, affichée dans une iframe isolée (sandbox, sans script) :
 * le contenu du document ne peut ni exécuter de code ni lire la page de l'application.
 */
function wordDocument(html: string) {
  return `<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'">
<base target="_blank">
<style>
  body { margin: 0; padding: 28px 32px; font: 15px/1.6 Calibri, "Segoe UI", Arial, sans-serif; color: #1f2328; background: #fff; }
  h1, h2, h3, h4 { line-height: 1.25; margin: 1.2em 0 .5em; }
  p { margin: 0 0 .7em; }
  img { max-width: 100%; height: auto; }
  table { border-collapse: collapse; margin: .8em 0; }
  td, th { border: 1px solid #d0d7de; padding: 4px 8px; vertical-align: top; }
  a { color: #0969da; }
  ul, ol { padding-left: 1.6em; }
</style></head><body>${html}</body></html>`;
}

const FRAME_HEIGHT = "h-[520px]";

/** Aperçu des documents Word (.docx) et des fichiers texte (configs, scripts, logs, CSV, Markdown…). */
export function DocumentPreview({ resourceId, title }: { resourceId: string; title: string }) {
  const { data, isLoading, error } = useQuery({
    queryKey: ["resource-preview", resourceId],
    queryFn: () => fetchPreview(resourceId),
    staleTime: 5 * 60 * 1000,
    retry: false,
  });

  if (isLoading) {
    return <div className={`${FRAME_HEIGHT} animate-shimmer rounded-xl`} aria-label="Chargement de l'aperçu" />;
  }

  if (error || !data || data.status === "none") {
    return error ? <PreviewNotice>{(error as Error).message}</PreviewNotice> : null;
  }

  if (data.status === "too-large") {
    return (
      <PreviewNotice>
        Fichier trop volumineux pour l&apos;aperçu ({formatMegabytes(data.bytes)}, maximum{" "}
        {formatMegabytes(data.limit)}). Utilise le bouton de téléchargement.
      </PreviewNotice>
    );
  }

  if (data.status === "error") {
    return <PreviewNotice>{data.message}</PreviewNotice>;
  }

  if (data.format === "html") {
    return (
      <div className="overflow-hidden rounded-xl border border-border/60 bg-white">
        <iframe
          title={`Aperçu ${title}`}
          srcDoc={wordDocument(data.content)}
          sandbox="allow-popups allow-popups-to-escape-sandbox"
          className={`${FRAME_HEIGHT} w-full`}
        />
      </div>
    );
  }

  return (
    <div className="space-y-2">
      <div className={`${FRAME_HEIGHT} overflow-auto rounded-xl border border-border/60 bg-muted/20`}>
        {data.format === "markdown" ? (
          <div className="p-4">
            <Markdown content={data.content} />
          </div>
        ) : (
          <pre className="min-w-max p-4 font-mono text-xs leading-relaxed whitespace-pre">{data.content}</pre>
        )}
      </div>
      {data.truncated ? (
        <p className="text-xs text-muted-foreground">
          Fichier long : seul le début est affiché. Télécharge-le pour le lire en entier.
        </p>
      ) : null}
    </div>
  );
}

function PreviewNotice({ children }: { children: React.ReactNode }) {
  return <p className="rounded-lg bg-muted/50 px-3 py-2 text-sm text-muted-foreground">{children}</p>;
}
