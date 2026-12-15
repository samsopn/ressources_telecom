import { fileExtension, getAiDocumentKind } from "@/lib/ai-document-kind";

/**
 * Nature du fichier dont on discute, pour adapter le chat (suggestions, texte d'accueil, icône).
 * - unreadable : fichier que l'IA ne lit pas (image, Excel, ZIP, .doc…)
 * - none       : pas de fichier (lien web)
 */
export type AiChatProfile =
  | "pdf"
  | "word"
  | "config"
  | "code"
  | "data"
  | "log"
  | "notes"
  | "unreadable"
  | "none";

const CONFIG_EXTENSIONS = new Set(["cfg", "conf", "config", "ini", "properties", "env", "toml", "yaml", "yml"]);
const CODE_EXTENSIONS = new Set([
  "sh", "bash", "ps1", "bat", "py", "js", "ts", "c", "h", "cpp", "java", "go", "rs", "sql", "html", "htm", "css",
]);
const DATA_EXTENSIONS = new Set(["csv", "tsv", "json", "xml"]);

export function getAiChatProfile(filePath?: string | null, mimeType?: string | null): AiChatProfile {
  if (!filePath) return "none";
  const kind = getAiDocumentKind(filePath, mimeType);
  if (!kind) return "unreadable";
  if (kind !== "text") return kind;

  const ext = fileExtension(filePath);
  const mime = (mimeType ?? "").split(";")[0].trim().toLowerCase();
  if (ext === "log") return "log";
  if (CONFIG_EXTENSIONS.has(ext) || mime.includes("yaml")) return "config";
  if (CODE_EXTENSIONS.has(ext) || ["application/x-sh", "application/javascript", "application/sql", "text/html"].includes(mime)) {
    return "code";
  }
  if (DATA_EXTENSIONS.has(ext) || ["text/csv", "application/json", "application/xml", "text/xml"].includes(mime)) {
    return "data";
  }
  return "notes";
}

/** Questions proposées quand la conversation est vide. */
const SUGGESTIONS: Record<AiChatProfile, string[]> = {
  pdf: [
    "Résume ce document en 5 points",
    "Explique les formules clés",
    "Fais-moi un quiz de 5 questions",
    "Quelles notions dois-je maîtriser avant ?",
  ],
  word: [
    "Résume ce document en 5 points",
    "Explique les notions clés",
    "Fais-moi un quiz de 5 questions",
    "Transforme-le en fiche de révision",
  ],
  config: [
    "Explique cette configuration bloc par bloc",
    "Y a-t-il des erreurs ou des failles de sécurité ?",
    "Quels protocoles et interfaces sont configurés ?",
    "Quelles commandes pour vérifier qu'elle fonctionne ?",
  ],
  code: [
    "Explique ce que fait ce script",
    "Y a-t-il des bugs ou des risques ?",
    "Comment l'exécuter, avec quels prérequis ?",
    "Propose des améliorations",
  ],
  data: [
    "Décris la structure de ces données",
    "Qu'est-ce qui ressort de ces données ?",
    "Repère les valeurs manquantes ou anormales",
    "Explique les champs utilisés",
  ],
  log: [
    "Résume ce qui s'est passé",
    "Quelles erreurs ou alertes vois-tu ?",
    "Quelle est la cause probable du problème ?",
    "Que dois-je vérifier ensuite ?",
  ],
  notes: [
    "Résume ces notes en 5 points",
    "Fais-moi un quiz à partir de ces notes",
    "Qu'est-ce qui manque ou est imprécis ?",
    "Transforme-les en fiche de révision",
  ],
  // L'IA ne voit que le titre, la description et les notes : questions sur le sujet
  unreadable: [
    "Explique-moi les notions clés de ce sujet",
    "Que dois-je retenir sur ce sujet ?",
    "Fais-moi un quiz de 5 questions sur ce sujet",
  ],
  none: [
    "De quoi parle cette ressource ?",
    "Explique-moi les notions clés",
    "Fais-moi un quiz de 5 questions",
  ],
};

/** Phrase d'accueil sous l'icône, quand la conversation est vide. */
const INTROS: Record<AiChatProfile, string> = {
  pdf: "Pose une question sur ce document : l'IA le lit et te répond à partir de son contenu.",
  word: "Pose une question sur ce document : l'IA le lit et te répond à partir de son contenu.",
  config: "Pose une question sur cette configuration : l'IA la lit et t'aide à la comprendre ou à la vérifier.",
  code: "Pose une question sur ce script : l'IA le lit et t'explique ce qu'il fait.",
  data: "Pose une question sur ces données : l'IA les lit et t'aide à les analyser.",
  log: "Pose une question sur ce journal : l'IA le lit et t'aide à trouver l'origine d'un problème.",
  notes: "Pose une question sur ces notes : l'IA les lit et t'aide à réviser.",
  unreadable:
    "L'IA ne sait pas lire ce type de fichier : elle répond à partir du titre, de la description et de tes notes.",
  none: "Pose une question sur cette ressource. L'IA n'ouvre pas le lien : elle s'appuie sur le titre, la description et tes notes.",
};

export function getChatSuggestions(profile: AiChatProfile) {
  return SUGGESTIONS[profile];
}

export function getChatIntro(profile: AiChatProfile) {
  return INTROS[profile];
}
