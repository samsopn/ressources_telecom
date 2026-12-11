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

/** Document joint à la requête (PDF en base64). */
export type AiAttachment = { mimeType: string; data: string };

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
${withDocument ? "Le document PDF de la ressource est joint : base-toi d'abord sur son contenu.\n" : ""}À partir des infos d'une ressource, propose une catégorie, des tags et une description courte.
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
Le document PDF de la ressource est joint. Lis-le et explique SON contenu de façon pédagogique (niveau étudiant).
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

/** Un message de conversation (le PDF éventuel est joint au premier message utilisateur). */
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
 * Appelle Gemini avec 2 tentatives par modèle (pause courte entre les deux),
 * puis bascule sur le modèle de secours si Google est saturé ou si le modèle n'existe plus.
 */
async function callGeminiWithFallback(
  apiKey: string,
  model: string,
  system: string,
  turns: ChatTurn[],
  attachment?: AiAttachment,
  maxOutputTokens?: number
) {
  const models = [...new Set([model, GEMINI_FALLBACK_MODEL])];
  let lastError: unknown;

  for (const candidate of models) {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        return await callGemini(apiKey, candidate, system, turns, attachment, maxOutputTokens);
      } catch (error) {
        lastError = error;
        const modelGone = error instanceof GeminiError && error.status === 404;
        if (modelGone) break; // modèle retiré → modèle suivant
        if (!isTransientGeminiError(error)) throw error; // ex. clé invalide : inutile d'insister
        if (attempt === 0) await sleep(1500);
      }
    }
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
  attachment?: AiAttachment,
  maxOutputTokens?: number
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

  const response = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
    {
      method: "POST",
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

  const data = await response.json().catch(() => null);
  if (!response.ok) {
    throw new GeminiError(data?.error?.message || "Erreur Gemini", response.status);
  }

  const text = data?.candidates?.[0]?.content?.parts
    ?.map((part: { text?: string }) => part.text ?? "")
    .join("");

  if (!text?.trim()) throw new Error("Réponse IA vide");
  return text.trim();
}

async function callOpenAiCompatible(
  baseUrl: string,
  apiKey: string,
  model: string,
  system: string,
  turns: ChatTurn[]
) {
  const response = await fetch(`${baseUrl}/chat/completions`, {
    method: "POST",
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

  const data = await response.json().catch(() => null);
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

  // Seul Gemini lit les PDF ; les API compatibles OpenAI reçoivent seulement le texte
  const document = config.provider === "gemini" ? attachment : undefined;
  const source: AiSource = {
    usedDocument: Boolean(document),
    notice:
      attachment && !document
        ? "Lecture du PDF disponible uniquement avec Gemini : réponse basée sur le titre et les notes."
        : notice,
  };

  const system = buildSystemPrompt(input.action, Boolean(document));
  const user = buildUserPrompt(input);

  const text =
    config.provider === "gemini"
      ? await callGeminiWithFallback(
          config.apiKey,
          config.model,
          system,
          [{ role: "user", content: user }],
          document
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
- Notes personnelles : ${r.notes || "(aucune)"}
${
  withDocument
    ? "Le document PDF de la ressource est joint au premier message : appuie tes réponses sur son contenu et cite les sections ou pages quand c'est utile."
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

  const document = config.provider === "gemini" ? attachment : undefined;
  const system = buildChatSystemPrompt(input, Boolean(document));
  const turns = trimHistory(input.messages);

  const reply =
    config.provider === "gemini"
      ? await callGeminiWithFallback(config.apiKey, config.model, system, turns, document, 3000)
      : await callOpenAiCompatible(config.baseUrl, config.apiKey, config.model, system, turns);

  return {
    reply,
    usedDocument: Boolean(document),
    notice:
      attachment && !document
        ? "Lecture du PDF disponible uniquement avec Gemini."
        : notice,
  };
}
