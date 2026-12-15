"use client";

import { useState } from "react";
import { FileText, Loader2, Sparkles, Wand2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Markdown } from "@/components/ui/markdown";
import { cn } from "@/lib/utils";
import { getAiDocumentKind } from "@/lib/ai-document-kind";

type AiSourcePayload = { usedDocument?: boolean; notice?: string };

type AiSuggestPayload = AiSourcePayload & {
  action: "suggest";
  categoryName: string | null;
  tags: string[];
  description: string;
};

type AiTextPayload = AiSourcePayload & {
  action: "summarize" | "explain";
  content: string;
};

type AiAssistButtonsProps = {
  title: string;
  description: string;
  url?: string;
  notes: string;
  /** Fichier de la ressource : PDF (Gemini), Word .docx ou texte, l'IA lit son contenu */
  filePath?: string | null;
  mimeType?: string | null;
  categoryNames: string[];
  onApplySuggest: (data: {
    categoryName: string | null;
    tags: string[];
    description: string;
  }) => void;
  onApplyNotes?: (notes: string) => void;
  className?: string;
  compact?: boolean;
};

export function AiAssistButtons({
  title,
  description,
  url,
  notes,
  filePath,
  mimeType,
  categoryNames,
  onApplySuggest,
  onApplyNotes,
  className,
  compact,
}: AiAssistButtonsProps) {
  const [loading, setLoading] = useState<"suggest" | "summarize" | "explain" | null>(
    null
  );
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [previewIsMarkdown, setPreviewIsMarkdown] = useState(false);
  const [source, setSource] = useState<AiSourcePayload | null>(null);
  const documentKind = getAiDocumentKind(filePath, mimeType);
  const hasDocument = documentKind !== null;

  async function run(action: "suggest" | "summarize" | "explain") {
    setLoading(action);
    setError(null);
    setPreview(null);
    setPreviewIsMarkdown(false);
    setSource(null);

    try {
      const response = await fetch("/api/ai/assist", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action,
          title,
          description,
          url,
          notes,
          categories: categoryNames,
          filePath: filePath ?? "",
          mimeType: mimeType ?? "",
        }),
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(
          typeof data?.error === "string" ? data.error : "Échec de l'IA"
        );
      }

      setSource({ usedDocument: data?.usedDocument, notice: data?.notice });

      if (action === "suggest") {
        const result = data as AiSuggestPayload;
        onApplySuggest({
          categoryName: result.categoryName,
          tags: result.tags,
          description: result.description,
        });
        setPreview(
          `Suggestions appliquées${
            result.tags.length ? ` · tags: ${result.tags.join(", ")}` : ""
          }`
        );
        return;
      }

      const result = data as AiTextPayload;
      if (action === "summarize" && onApplyNotes) {
        onApplyNotes(result.content);
        setPreview("Résumé appliqué aux notes.");
      } else {
        setPreview(result.content);
        setPreviewIsMarkdown(true);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Échec de l'IA");
    } finally {
      setLoading(null);
    }
  }

  return (
    <div
      className={cn(
        "rounded-xl border border-primary/20 bg-primary/5 p-3",
        className
      )}
    >
      <div className="mb-2 flex items-center gap-2 text-sm font-medium text-primary">
        <Sparkles className="size-4" />
        Assistant IA
      </div>

      <div className={cn("flex flex-wrap gap-2", compact && "gap-1.5")}>
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={Boolean(loading) || !title.trim()}
          onClick={() => void run("suggest")}
        >
          {loading === "suggest" ? (
            <Loader2 className="size-3.5 animate-spin" />
          ) : (
            <Wand2 className="size-3.5" />
          )}
          Tags & catégorie
        </Button>

        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={Boolean(loading) || !notes.trim()}
          onClick={() => void run("summarize")}
        >
          {loading === "summarize" ? (
            <Loader2 className="size-3.5 animate-spin" />
          ) : (
            <Sparkles className="size-3.5" />
          )}
          Résumer notes
        </Button>

        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={Boolean(loading) || (!title.trim() && !notes.trim())}
          onClick={() => void run("explain")}
        >
          {loading === "explain" ? (
            <Loader2 className="size-3.5 animate-spin" />
          ) : (
            <Sparkles className="size-3.5" />
          )}
          {documentKind === "pdf" ? "Expliquer le PDF" : hasDocument ? "Expliquer le document" : "Expliquer"}
        </Button>
      </div>

      {loading && loading !== "summarize" && hasDocument ? (
        <p className="mt-2 text-xs text-muted-foreground">Lecture du document en cours…</p>
      ) : null}

      {error ? <p className="mt-2 text-xs text-destructive">{error}</p> : null}
      {source?.usedDocument ? (
        <p className="mt-2 flex items-center gap-1.5 text-[11px] font-medium text-primary">
          <FileText className="size-3.5" />
          Réponse basée sur le contenu du document
        </p>
      ) : null}
      {source?.notice ? (
        <p className="mt-2 text-[11px] text-amber-700 dark:text-amber-400">{source.notice}</p>
      ) : null}
      {preview ? (
        previewIsMarkdown ? (
          <div className="mt-2 max-h-[28rem] overflow-y-auto rounded-lg border border-border/50 bg-background/80 p-3">
            <Markdown content={preview} className="text-sm" />
          </div>
        ) : (
          <div className="mt-2 max-h-48 overflow-y-auto rounded-lg border border-border/50 bg-background/80 p-2 text-xs leading-relaxed whitespace-pre-wrap">
            {preview}
          </div>
        )
      ) : null}
      <p className="mt-2 text-[11px] text-muted-foreground">
        Nécessite une clé API (`GEMINI_API_KEY` recommandé, gratuit).
      </p>
    </div>
  );
}
