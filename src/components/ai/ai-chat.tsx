"use client";

import { useEffect, useRef, useState } from "react";
import {
  ArrowUp,
  Check,
  Copy,
  File as FileIcon,
  FileCode,
  FileCog,
  FileSpreadsheet,
  FileText,
  Link2,
  Loader2,
  MessageSquarePlus,
  NotebookPen,
  RotateCcw,
  ScrollText,
  Sparkles,
  type LucideIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Markdown } from "@/components/ui/markdown";
import { cn } from "@/lib/utils";
import { aiDocumentLabel, getAiDocumentKind } from "@/lib/ai-document-kind";
import { getAiChatProfile, getChatIntro, type AiChatProfile } from "@/lib/ai-chat-profile";

/** Icône d'accueil selon le type de fichier. */
const PROFILE_ICONS: Record<AiChatProfile, LucideIcon> = {
  pdf: FileText,
  word: FileText,
  notes: FileText,
  config: FileCog,
  code: FileCode,
  data: FileSpreadsheet,
  log: ScrollText,
  unreadable: FileIcon,
  none: Link2,
};

type ChatMessage = { role: "user" | "assistant"; content: string };

export type ChatResourceContext = {
  id: string;
  title: string;
  description?: string | null;
  url?: string | null;
  /** Liens supplémentaires de la ressource (« Nom : https://… ») */
  links?: string[];
  notes?: string | null;
  filePath?: string | null;
  mimeType?: string | null;
};

type AiChatProps = {
  /** Ressource dont on discute ; absent = assistant général */
  resource?: ChatResourceContext;
  /** Questions proposées quand la conversation est vide */
  suggestions?: string[];
  /** Ajoute une réponse aux notes de la ressource */
  onSaveToNotes?: (content: string) => Promise<void> | void;
  className?: string;
  /** Hauteur de la zone de messages */
  heightClassName?: string;
};

const STORAGE_PREFIX = "ai-chat:";

function loadHistory(key: string): ChatMessage[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_PREFIX + key);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.slice(-60) : [];
  } catch {
    return [];
  }
}

function saveHistory(key: string, messages: ChatMessage[]) {
  try {
    if (messages.length) {
      window.localStorage.setItem(STORAGE_PREFIX + key, JSON.stringify(messages.slice(-60)));
    } else {
      window.localStorage.removeItem(STORAGE_PREFIX + key);
    }
  } catch {
    /* stockage indisponible (navigation privée…) : la conversation reste en mémoire */
  }
}

export function AiChat({
  resource,
  suggestions = [],
  onSaveToNotes,
  className,
  heightClassName = "h-[28rem]",
}: AiChatProps) {
  const storageKey = resource?.id ?? "general";
  const [messages, setMessages] = useState<ChatMessage[]>(() => loadHistory(storageKey));
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [usedDocument, setUsedDocument] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [copiedIndex, setCopiedIndex] = useState<number | null>(null);
  const [savedIndex, setSavedIndex] = useState<number | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  // PDF, Word (.docx) ou fichier texte : l'IA en lit le contenu
  const documentKind = getAiDocumentKind(resource?.filePath, resource?.mimeType);
  const hasDocument = documentKind !== null;
  const documentLabel = documentKind ? aiDocumentLabel(documentKind) : "";
  const profile = getAiChatProfile(resource?.filePath, resource?.mimeType);
  const IntroIcon = resource ? PROFILE_ICONS[profile] : Sparkles;

  useEffect(() => {
    saveHistory(storageKey, messages);
  }, [storageKey, messages]);

  useEffect(() => {
    const element = scrollRef.current;
    if (element) element.scrollTo({ top: element.scrollHeight, behavior: "smooth" });
  }, [messages, loading]);

  function autosize() {
    const element = textareaRef.current;
    if (!element) return;
    element.style.height = "auto";
    element.style.height = `${Math.min(element.scrollHeight, 160)}px`;
  }

  async function send(history: ChatMessage[]) {
    setLoading(true);
    setError(null);
    try {
      const response = await fetch("/api/ai/chat", {
        method: "POST",
        // Le serveur abandonne vers 50 s ; au-delà, la réponse ne viendra plus
        signal: AbortSignal.timeout(75_000),
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          messages: history.slice(-20),
          resource: resource
            ? {
                title: resource.title,
                description: resource.description ?? "",
                url: resource.url ?? "",
                links: resource.links ?? [],
                notes: resource.notes ?? "",
                filePath: resource.filePath ?? "",
                mimeType: resource.mimeType ?? "",
              }
            : undefined,
        }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(
          typeof data?.error === "string"
            ? data.error
            : response.status === 504
              ? "Le serveur a coupé la demande : l'IA a mis trop de temps. Réessaie."
              : "L'IA n'a pas répondu"
        );
      }
      setUsedDocument(Boolean(data.usedDocument));
      setNotice(data.notice ?? null);
      setMessages([...history, { role: "assistant", content: String(data.reply) }]);
    } catch (err) {
      setError(
        err instanceof Error && err.name === "TimeoutError"
          ? "Pas de réponse après 75 secondes. Réessaie, ou pose une question plus courte."
          : err instanceof Error
            ? err.message
            : "L'IA n'a pas répondu"
      );
    } finally {
      setLoading(false);
      textareaRef.current?.focus();
    }
  }

  function submit(text: string) {
    const content = text.trim();
    if (!content || loading) return;
    const history: ChatMessage[] = [...messages, { role: "user", content }];
    setMessages(history);
    setInput("");
    requestAnimationFrame(autosize);
    void send(history);
  }

  function retry() {
    // Renvoie la conversation telle quelle (le dernier message est celui de l'utilisateur)
    if (messages.at(-1)?.role === "user") void send(messages);
  }

  function reset() {
    setMessages([]);
    setError(null);
    setNotice(null);
    setUsedDocument(false);
  }

  async function copy(index: number, content: string) {
    try {
      await navigator.clipboard.writeText(content);
      setCopiedIndex(index);
      window.setTimeout(() => setCopiedIndex(null), 1500);
    } catch {
      /* presse-papiers refusé */
    }
  }

  async function saveToNotes(index: number, content: string) {
    if (!onSaveToNotes) return;
    await onSaveToNotes(content);
    setSavedIndex(index);
    window.setTimeout(() => setSavedIndex(null), 2000);
  }

  return (
    <div className={cn("flex flex-col overflow-hidden rounded-xl border border-border/70 bg-card", className)}>
      <div className="flex items-center gap-2 border-b border-border/60 px-4 py-2.5">
        <Sparkles className="size-4 text-primary" />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold">
            {resource ? "Discuter avec l'IA" : "Assistant réseaux & télécoms"}
          </p>
          {resource ? (
            <p className="truncate text-xs text-muted-foreground">
              {hasDocument
                ? usedDocument
                  ? `L'IA a lu ${documentLabel} de cette ressource`
                  : `L'IA lira ${documentLabel} de cette ressource`
                : "L'IA connaît le titre, la description et tes notes"}
            </p>
          ) : null}
        </div>
        {messages.length ? (
          <Button variant="ghost" size="sm" onClick={reset} disabled={loading} title="Nouvelle conversation">
            <MessageSquarePlus className="size-4" />
            <span className="hidden sm:inline">Nouvelle</span>
          </Button>
        ) : null}
      </div>

      <div ref={scrollRef} className={cn("min-h-0 overflow-y-auto px-3 py-4 sm:px-4", heightClassName)} aria-live="polite">
        {messages.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center gap-4 text-center">
            <div className="flex size-11 items-center justify-center rounded-full bg-primary/10 text-primary">
              <IntroIcon className="size-5" />
            </div>
            <p className="max-w-sm text-sm text-muted-foreground">
              {resource
                ? getChatIntro(profile)
                : "Pose n'importe quelle question sur les réseaux et les télécoms."}
            </p>
            {suggestions.length ? (
              <div className="flex max-w-lg flex-wrap justify-center gap-2">
                {suggestions.map((suggestion) => (
                  <button
                    key={suggestion}
                    type="button"
                    onClick={() => submit(suggestion)}
                    className="rounded-full border border-border bg-background px-3 py-1.5 text-xs transition-colors hover:border-primary/50 hover:bg-primary/5"
                  >
                    {suggestion}
                  </button>
                ))}
              </div>
            ) : null}
          </div>
        ) : (
          <div className="space-y-4">
            {messages.map((message, index) =>
              message.role === "user" ? (
                <div key={index} className="flex justify-end">
                  <div className="max-w-[85%] rounded-2xl rounded-br-md bg-primary px-3.5 py-2 text-sm whitespace-pre-wrap text-primary-foreground">
                    {message.content}
                  </div>
                </div>
              ) : (
                <div key={index} className="group flex gap-2.5">
                  <div className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
                    <Sparkles className="size-3.5" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="rounded-2xl rounded-tl-md bg-muted/70 px-3.5 py-2.5">
                      <Markdown content={message.content} className="text-sm" />
                    </div>
                    <div className="mt-1 flex gap-1 opacity-70 transition-opacity group-hover:opacity-100">
                      <button
                        type="button"
                        onClick={() => void copy(index, message.content)}
                        className="flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] text-muted-foreground hover:bg-muted hover:text-foreground"
                      >
                        {copiedIndex === index ? <Check className="size-3" /> : <Copy className="size-3" />}
                        {copiedIndex === index ? "Copié" : "Copier"}
                      </button>
                      {onSaveToNotes ? (
                        <button
                          type="button"
                          onClick={() => void saveToNotes(index, message.content)}
                          className="flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] text-muted-foreground hover:bg-muted hover:text-foreground"
                        >
                          {savedIndex === index ? <Check className="size-3" /> : <NotebookPen className="size-3" />}
                          {savedIndex === index ? "Ajouté aux notes" : "Ajouter aux notes"}
                        </button>
                      ) : null}
                    </div>
                  </div>
                </div>
              )
            )}

            {loading ? (
              <div className="flex items-center gap-2.5">
                <div className="flex size-7 items-center justify-center rounded-full bg-primary/10 text-primary">
                  <Loader2 className="size-3.5 animate-spin" />
                </div>
                <span className="text-xs text-muted-foreground">
                  {hasDocument && messages.length <= 1 ? "Lecture du document et rédaction…" : "L'IA réfléchit…"}
                </span>
              </div>
            ) : null}

            {error ? (
              <div className="flex flex-wrap items-center gap-2 rounded-lg bg-destructive/10 px-3 py-2 text-xs text-destructive">
                <span className="flex-1">{error}</span>
                <Button size="sm" variant="outline" onClick={retry}>
                  <RotateCcw className="size-3.5" />
                  Réessayer
                </Button>
              </div>
            ) : null}

            {notice ? <p className="text-[11px] text-amber-700 dark:text-amber-400">{notice}</p> : null}
          </div>
        )}
      </div>

      <form
        className="flex items-end gap-2 border-t border-border/60 bg-background/60 p-2.5"
        onSubmit={(event) => {
          event.preventDefault();
          submit(input);
        }}
      >
        <textarea
          ref={textareaRef}
          value={input}
          rows={1}
          onChange={(event) => {
            setInput(event.target.value);
            autosize();
          }}
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
              event.preventDefault();
              submit(input);
            }
          }}
          placeholder={resource ? "Pose ta question sur cette ressource…" : "Pose ta question…"}
          aria-label="Message"
          className="max-h-40 min-h-10 flex-1 resize-none rounded-lg border border-input bg-background px-3 py-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/30"
        />
        <Button type="submit" size="icon" className="size-10 shrink-0" disabled={!input.trim() || loading} aria-label="Envoyer">
          {loading ? <Loader2 className="size-4 animate-spin" /> : <ArrowUp className="size-4" />}
        </Button>
      </form>
      <p className="px-3 pb-2 text-[10px] text-muted-foreground">
        Entrée pour envoyer · Maj+Entrée pour aller à la ligne · L&apos;IA peut se tromper.
      </p>
    </div>
  );
}
