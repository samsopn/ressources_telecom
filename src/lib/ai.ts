import { z } from "zod";

export const aiAssistSchema = z.object({
  action: z.enum(["suggest", "summarize", "explain"]),
  title: z.string().optional().default(""),
  description: z.string().optional().default(""),
  url: z.string().optional().default(""),
  notes: z.string().optional().default(""),
  categories: z.array(z.string()).optional().default([]),
  /** Fichier de la ressource (PDF lu par l'IA si possible) */
  filePath: z.string().optional().default(""),
  mimeType: z.string().optional().default(""),
});

/** Fichier envoyé tel quel à Gemini (PDF en base64). */
type InlineFile = { mimeType: string; data: string };

/**
 * Document joint à la requête :
 * - pdf  : lu par Gemini uniquement
 * - text : texte extrait (Word, fichiers texte), lisible par tous les fournisseurs
 */
export type AiAttachment =
  | ({ kind: "pdf" } & InlineFile)
  | { kind: "text"; label: string; text: string; truncated: boolean };

/** Ce que l'IA recevra réellement du document, selon le fournisseur. */
function prepareDocument(attachment: AiAttachment | undefined, provider: "gemini" | "openai") {
  const pdf: InlineFile | undefined =
    attachment?.kind === "pdf" && provider === "gemini"
      ? { mimeType: attachment.mimeType, data: attachment.data }
      : undefined;
  const text = attachment?.kind === "text" ? attachment : undefined;
  const notices: string[] = [];
  if (attachment?.kind === "pdf" && !pdf) {
    notices.push("Lecture du PDF disponible uniquement avec Gemini : réponse basée sur le titre et les notes.");
  }
  if (text?.truncated) {
    notices.push(`Document long : l'IA n'a lu que le début de ${text.label}.`);
  }
  return { pdf, text, used: Boolean(pdf || text), notices };
}

/** Place le texte du document avant la question (Gemini comme API compatibles OpenAI). */
function withDocumentText(content: string, text: Extract<AiAttachment, { kind: "text" }>) {
  return `Contenu de ${text.label} de la ressource (texte extrait${text.truncated ? ", début seulement" : ""}) :
"""
${text.text}
"""

${content}`;
}

function joinNotices(...notices: (string | undefined)[]) {
  const list = notices.filter(Boolean);
  return list.length ? list.join(" ") : undefined;
}

export type AiAssistInput = z.infer<typeof aiAssistSchema>;

/** D'où l'IA a tiré sa réponse, affiché sous le résultat */
export type AiSource = { usedDocument: boolean; notice?: string };

export type AiSuggestResult = AiSource & {
  action: "suggest";
  categoryName: string | null;
  tags: string[];
  description: string;
};

export type AiTextResult = AiSource & {
  action: "summarize" | "explain";
  content: string;
};

export type AiAssistResult = AiSuggestResult | AiTextResult;

function getAiConfig() {
  const geminiKey = process.env.GEMINI_API_KEY?.trim();
  if (geminiKey) {
    return {
      provider: "gemini" as const,
      apiKey: geminiKey,
      // Alias maintenu par Google : pointe toujours vers le Flash le plus récent
      // (évite les erreurs quand un modèle versionné est retiré).
      model: process.env.AI_MODEL?.trim() || "gemini-flash-latest",
    };
  }

  const apiKey =
    process.env.AI_API_KEY?.trim() ||
    process.env.OPENAI_API_KEY?.trim() ||
    process.env.GROQ_API_KEY?.trim();

  if (!apiKey) return null;

  const baseUrl =
    process.env.AI_BASE_URL?.trim() ||
    (process.env.GROQ_API_KEY ? "https://api.groq.com/openai/v1" : "https://api.openai.com/v1");

  const model =
    process.env.AI_MODEL?.trim() ||
    (process.env.GROQ_API_KEY ? "llama-3.3-70b-versatile" : "gpt-4o-mini");

  return {
    provider: "openai" as const,
    apiKey,
    baseUrl: baseUrl.replace(/\/$/, ""),
    model,
  };
}

export function isAiConfigured() {
  return Boolean(getAiConfig());
}

export function getAiDiagnostics() {
  const config = getAiConfig();
  return {
    configured: Boolean(config),
    provider: config?.provider ?? null,
    model: config?.model ?? null,
  };
}

function buildSystemPrompt(action: AiAssistInput["action"], withDocument: boolean) {
  const base =
    "Tu es un assistant expert en réseaux et télécoms (routing, switching, BGP, MPLS, 5G, fibre, CCNA/CCNP). Réponds toujours en français.";

  if (action === "suggest") {
    return `${base}
${withDocument ? "Le document de la ressource est joint (PDF ou texte extrait) : base-toi d'abord sur son contenu.\n" : ""}À partir des infos d'une ressource, propose une catégorie, des tags et une description courte.
Réponds UNIQUEMENT avec un JSON valide de la forme:
{"categoryName":"Nom ou null","tags":["tag1","tag2"],"description":"2-3 phrases max"}
Si une liste de catégories est fournie, categoryName DOIT être l'une d'elles (ou null).
Les tags sont courts (1-3 mots), techniques, sans #.`;
  }

  if (action === "summarize") {
    return `${base}
Résume les notes personnelles en Markdown clair (titres courts, listes à puces, points clés).
Ne invente pas de faits absents des notes.`;
  }

  if (withDocument) {
    return `${base}
Le document de la ressource est joint (PDF ou texte extrait). Lis-le et explique SON contenu de façon pédagogique (niveau étudiant).
Structure en Markdown :
- ## Idée principale (2-3 phrases)
- ## Plan du document (sections dans l'ordre)
- ## Notions et formules clés (formules en texte simple, ex: X(jω) = ∫ x(t)·e^(-jωt) dt)
- ## Points à retenir / pièges fréquents
- ## Pour s'entraîner (1-2 exercices ou pistes de lab si pertinent)
Reste fidèle au document, n'invente pas ce qui n'y est pas. 350-600 mots.`;
  }

  return `${base}
Explique la ressource de façon pédagogique (niveau étudiant / lab).
Structure en Markdown: idée principale, points clés, pièges fréquents, piste de lab si pertinent.
Reste concis (200-350 mots).`;
}

function buildUserPrompt(input: AiAssistInput) {
  const lines = [
    `Titre: ${input.title || "(vide)"}`,
    `Description: ${input.description || "(vide)"}`,
    `URL: ${input.url || "(aucune)"}`,
    `Notes:\n${input.notes || "(aucune)"}`,
  ];

  if (input.action === "suggest" && input.categories.length > 0) {
    lines.push(`Catégories disponibles: ${input.categories.join(", ")}`);
  }

  return lines.join("\n");
}

/** Un message de conversation (le document éventuel est joint au premier message utilisateur). */
export type ChatTurn = { role: "user" | "assistant"; content: string };

/** Modèle de secours (quota et charge séparés du modèle principal). */
const GEMINI_FALLBACK_MODEL = "gemini-flash-lite-latest";

class GeminiError extends Error {
  constructor(
    message: string,
    readonly status: number
  ) {
    super(message);
  }
}

/** Surcharge / quota / erreur serveur : ça vaut le coup de réessayer ou de changer de modèle. */
function isTransientGeminiError(error: unknown) {
  if (!(error instanceof GeminiError)) return false;
  return (
    [429, 500, 502, 503, 504].includes(error.status) ||
    /high demand|overloaded|unavailable|try again/i.test(error.message)
  );
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Temps total accordé à l'IA, tentatives comprises. Vercel coupe la fonction à 60 s (maxDuration) :
 * sans cette limite, le serveur était tué en pleine attente et le navigateur restait sans réponse.
 */
const AI_TOTAL_BUDGET_MS = 45_000; // + lecture du PDF et de la base : reste sous 60 s
/** Durée maximale d'une tentative. */
const AI_ATTEMPT_MAX_MS = 30_000;
/** En dessous, une nouvelle tentative n'a pas le temps d'aboutir. */
const AI_MIN_ATTEMPT_MS = 8_000;
const TIMEOUT_STATUS = 408;

export const AI_TIMEOUT_MESSAGE =
  "L'IA a mis trop de temps à répondre (document long ou service saturé). Réessaie, ou pose une question plus courte.";

function isTimeoutError(error: unknown) {
  return error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError");
}

/**
 * Appelle Gemini avec 2 tentatives par modèle (pause courte entre les deux),
 * puis bascule sur le modèle de secours si Google est saturé, trop lent, ou si le modèle n'existe plus.
 * Le tout tient dans AI_TOTAL_BUDGET_MS.
 */
async function callGeminiWithFallback(
  apiKey: string,
  model: string,
  system: string,
  turns: ChatTurn[],
  attachment?: InlineFile,
  maxOutputTokens?: number
) {
  const models = [...new Set([model, GEMINI_FALLBACK_MODEL])];
  const deadline = Date.now() + AI_TOTAL_BUDGET_MS;
  let lastError: unknown;

  for (const candidate of models) {
    for (let attempt = 0; attempt < 2; attempt++) {
      const remaining = deadline - Date.now();
      if (remaining < AI_MIN_ATTEMPT_MS) break;
      try {
        // Une tentative ne prend pas tout le budget : il en reste pour le modèle de secours
        const timeout = Math.min(remaining, AI_ATTEMPT_MAX_MS);
        return await callGemini(apiKey, candidate, system, turns, attachment, maxOutputTokens, timeout);
      } catch (error) {
        lastError = error;
        const status = error instanceof GeminiError ? error.status : 0;
        if (status === 404) break; // modèle retiré → modèle suivant
        if (status === TIMEOUT_STATUS) break; // trop lent → le modèle de secours, plus rapide
        if (!isTransientGeminiError(error)) throw error; // ex. clé invalide : inutile d'insister
        if (attempt === 0) await sleep(1500);
      }
    }
  }

  if (lastError instanceof GeminiError && lastError.status === TIMEOUT_STATUS) {
    throw new Error(AI_TIMEOUT_MESSAGE);
  }
  if (isTransientGeminiError(lastError)) {
    throw new Error(
      "Gemini est saturé en ce moment (offre gratuite). Réessaie dans une minute."
    );
  }
  throw lastError instanceof Error ? lastError : new Error("Erreur Gemini");
}

async function callGemini(
  apiKey: string,
  model: string,
  system: string,
  turns: ChatTurn[],
  attachment?: InlineFile,
  maxOutputTokens?: number,
  timeoutMs = AI_TOTAL_BUDGET_MS
) {
  const firstUser = turns.findIndex((turn) => turn.role === "user");
  const contents = turns.map((turn, i) => ({
    role: turn.role === "assistant" ? "model" : "user",
    parts: [
      ...(attachment && i === firstUser
        ? [{ inlineData: { mimeType: attachment.mimeType, data: attachment.data } }]
        : []),
      { text: turn.content },
    ],
  }));

  // Le délai couvre l'envoi, la génération et la lecture de la réponse
  const signal = AbortSignal.timeout(timeoutMs);
  let response: Response;
  let data: {
    error?: { message?: string };
    candidates?: { finishReason?: string; content?: { parts?: { text?: string }[] } }[];
  } | null;
  try {
    response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
      {
        method: "POST",
        signal,
        // Clé en en-tête plutôt que dans l'URL (qui finit dans les logs)
        headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: system }] },
          contents,
          generationConfig: {
            temperature: 0.4,
            maxOutputTokens: maxOutputTokens ?? (attachment ? 2500 : 1200),
          },
        }),
      }
    );
    data = await response.json().catch((error) => {
      if (isTimeoutError(error)) throw error;
      return null;
    });
  } catch (error) {
    if (isTimeoutError(error)) throw new GeminiError(AI_TIMEOUT_MESSAGE, TIMEOUT_STATUS);
    throw error;
  }

  if (!response.ok) {
    throw new GeminiError(data?.error?.message || "Erreur Gemini", response.status);
  }

  const candidate = data?.candidates?.[0];
  const text = candidate?.content?.parts?.map((part) => part.text ?? "").join("");

  if (!text?.trim()) {
    throw new Error(
      candidate?.finishReason === "MAX_TOKENS"
        ? "Réponse IA coupée avant la fin (trop longue). Pose une question plus précise."
        : "Réponse IA vide"
    );
  }
  return text.trim();
}

async function callOpenAiCompatible(
  baseUrl: string,
  apiKey: string,
  model: string,
  system: string,
  turns: ChatTurn[]
) {
  let response: Response;
  let data: { error?: { message?: string }; choices?: { message?: { content?: string } }[] } | null;
  try {
    response = await fetch(`${baseUrl}/chat/completions`, {
      method: "POST",
      signal: AbortSignal.timeout(AI_TOTAL_BUDGET_MS),
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model,
        temperature: 0.4,
        messages: [{ role: "system", content: system }, ...turns],
      }),
    });
    data = await response.json().catch((error) => {
      if (isTimeoutError(error)) throw error;
      return null;
    });
  } catch (error) {
    if (isTimeoutError(error)) throw new Error(AI_TIMEOUT_MESSAGE);
    throw error;
  }
  if (!response.ok) {
    throw new Error(data?.error?.message || `Erreur API IA (${response.status})`);
  }

  const text = data?.choices?.[0]?.message?.content;
  if (!text?.trim()) throw new Error("Réponse IA vide");
  return String(text).trim();
}

function extractJsonObject(text: string) {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const raw = fenced?.[1]?.trim() ?? text.trim();
  const start = raw.indexOf("{");
  const end = raw.lastIndexOf("}");
  if (start === -1 || end === -1) {
    throw new Error("JSON IA invalide");
  }
  return JSON.parse(raw.slice(start, end + 1)) as {
    categoryName?: string | null;
    tags?: string[];
    description?: string;
  };
}

export async function runAiAssist(
  input: AiAssistInput,
  attachment?: AiAttachment,
  notice?: string
): Promise<AiAssistResult> {
  const config = getAiConfig();
  if (!config) {
    throw new Error(
      "IA non configurée. Ajoute GEMINI_API_KEY ou OPENAI_API_KEY (ou AI_API_KEY) puis Redeploy."
    );
  }

  // Seul Gemini lit les PDF ; le texte extrait (Word, fichiers texte) va à tous les fournisseurs
  const document = prepareDocument(attachment, config.provider);
  const source: AiSource = {
    usedDocument: document.used,
    notice: joinNotices(notice, ...document.notices),
  };

  const system = buildSystemPrompt(input.action, document.used);
  const basePrompt = buildUserPrompt(input);
  const user = document.text ? withDocumentText(basePrompt, document.text) : basePrompt;

  const text =
    config.provider === "gemini"
      ? await callGeminiWithFallback(
          config.apiKey,
          config.model,
          system,
          [{ role: "user", content: user }],
          document.pdf
        )
      : await callOpenAiCompatible(
          config.baseUrl,
          config.apiKey,
          config.model,
          system,
          [{ role: "user", content: user }]
        );

  if (input.action === "suggest") {
    const parsed = extractJsonObject(text);
    const tags = Array.isArray(parsed.tags)
      ? parsed.tags
          .map((tag) => String(tag).replace(/^#/, "").trim())
          .filter(Boolean)
          .slice(0, 8)
      : [];

    let categoryName =
      typeof parsed.categoryName === "string" ? parsed.categoryName.trim() : null;
    if (categoryName && input.categories.length > 0) {
      const match = input.categories.find(
        (name) => name.toLowerCase() === categoryName!.toLowerCase()
      );
      categoryName = match ?? null;
    }

    return {
      ...source,
      action: "suggest",
      categoryName,
      tags,
      description:
        typeof parsed.description === "string"
          ? parsed.description.trim()
          : "",
    };
  }

  return {
    ...source,
    action: input.action,
    content: text,
  };
}

/* ------------------------------------------------------------------ */
/* Chat conversationnel                                                */
/* ------------------------------------------------------------------ */

export const aiChatSchema = z.object({
  messages: z
    .array(
      z.object({
        role: z.enum(["user", "assistant"]),
        // Large : les réponses de l'IA (jusqu'à ~3000 tokens) sont renvoyées dans l'historique
        content: z.string().trim().min(1).max(30_000),
      })
    )
    .min(1)
    .max(40),
  /** Ressource dont on discute (absente = assistant général) */
  resource: z
    .object({
      title: z.string().optional().default(""),
      description: z.string().optional().default(""),
      url: z.string().optional().default(""),
      links: z.array(z.string().max(2200)).max(20).optional().default([]),
      notes: z.string().optional().default(""),
      filePath: z.string().optional().default(""),
      mimeType: z.string().optional().default(""),
    })
    .optional(),
});

export type AiChatInput = z.infer<typeof aiChatSchema>;
export type AiChatResult = AiSource & { reply: string };

/** Garde les 20 derniers messages, en commençant par un message utilisateur. */
function trimHistory(messages: ChatTurn[]) {
  let recent = messages.slice(-20);
  const firstUser = recent.findIndex((m) => m.role === "user");
  recent = firstUser > 0 ? recent.slice(firstUser) : recent;
  return recent;
}

function buildChatSystemPrompt(input: AiChatInput, withDocument: boolean) {
  const base = `Tu es un tuteur expert en réseaux et télécoms (routing, switching, BGP, OSPF, MPLS, 5G, fibre, traitement du signal, CCNA/CCNP).
Tu discutes avec un étudiant : réponds en français, de façon claire et pédagogique, en Markdown (titres courts, listes, formules en texte simple).
Adapte la longueur à la question : courte pour une question simple, détaillée si on te demande d'expliquer.
Si tu ne sais pas ou si l'info n'est pas dans le document, dis-le au lieu d'inventer.`;

  if (!input.resource) return base;

  const r = input.resource;
  return `${base}

La conversation porte sur cette ressource de l'étudiant :
- Titre : ${r.title || "(vide)"}
- Description : ${r.description || "(vide)"}
- URL : ${r.url || "(aucune)"}
${r.links.length ? `- Autres liens (l'IA ne les ouvre pas) : ${r.links.join(" ; ")}\n` : ""}- Notes personnelles : ${r.notes || "(aucune)"}
${
  withDocument
    ? "Le document de la ressource (PDF ou texte extrait) est joint au premier message : appuie tes réponses sur son contenu et cite les sections ou pages quand c'est utile."
    : "Le contenu du document n'est pas disponible : appuie-toi sur le titre, la description et les notes, et précise-le si besoin."
}`;
}

export async function runAiChat(
  input: AiChatInput,
  attachment?: AiAttachment,
  notice?: string
): Promise<AiChatResult> {
  const config = getAiConfig();
  if (!config) {
    throw new Error(
      "IA non configurée. Ajoute GEMINI_API_KEY ou OPENAI_API_KEY (ou AI_API_KEY) puis Redeploy."
    );
  }

  const document = prepareDocument(attachment, config.provider);
  const system = buildChatSystemPrompt(input, document.used);
  let turns = trimHistory(input.messages);

  // Le texte extrait est joint au premier message utilisateur, comme le PDF
  const textDocument = document.text;
  if (textDocument) {
    const firstUser = turns.findIndex((turn) => turn.role === "user");
    turns = turns.map((turn, i) =>
      i === firstUser ? { ...turn, content: withDocumentText(turn.content, textDocument) } : turn
    );
  }

  const reply =
    config.provider === "gemini"
      ? await callGeminiWithFallback(config.apiKey, config.model, system, turns, document.pdf, 3000)
      : await callOpenAiCompatible(config.baseUrl, config.apiKey, config.model, system, turns);

  return {
    reply,
    usedDocument: document.used,
    notice: joinNotices(notice, ...document.notices),
  };
}
