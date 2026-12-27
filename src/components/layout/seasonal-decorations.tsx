"use client";

import { useMemo, useSyncExternalStore, type CSSProperties } from "react";
import { getActiveFestivity, getFestivityDate, isFestivityId, type FestivityId } from "@/lib/festivities";

const STORAGE_KEY = "festive-decorations";
const CHANGE_EVENT = "festive-decorations-change";
// Nouveau nom de clé : les bannières fermées pendant un essai « ?fete=… » (ancienne clé) réapparaissent
const BANNER_KEY = "festive-banner-closed";

function subscribe(onChange: () => void) {
  window.addEventListener("storage", onChange);
  window.addEventListener(CHANGE_EVENT, onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener(CHANGE_EVENT, onChange);
  };
}

function readEnabled() {
  try {
    return window.localStorage.getItem(STORAGE_KEY) !== "off";
  } catch {
    return true;
  }
}

/** Décorations des fêtes activées ou non (réglage propre à ce navigateur). */
export function useFestiveDecorations() {
  const enabled = useSyncExternalStore(subscribe, readEnabled, () => false);
  const setEnabled = (value: boolean) => {
    try {
      if (value) window.localStorage.removeItem(STORAGE_KEY);
      else window.localStorage.setItem(STORAGE_KEY, "off");
    } catch {
      // Stockage indisponible (navigation privée stricte) : le réglage ne sera pas retenu
    }
    window.dispatchEvent(new Event(CHANGE_EVENT));
  };
  return { enabled, setEnabled };
}

/** Fête du jour ; « ?fete=noel » (ou paques, halloween…) dans l'adresse permet d'en essayer une autre. */
function readFestivity(): FestivityId | "" {
  const forced = new URLSearchParams(window.location.search).get("fete");
  if (forced === "aucune") return "";
  if (isFestivityId(forced)) return forced;
  return getActiveFestivity(new Date()) ?? "";
}

export function useActiveFestivity() {
  const value = useSyncExternalStore<FestivityId | "">(subscribe, readFestivity, () => "");
  return value || null;
}

/** Essai d'une fête avec « ?fete=… » dans l'adresse. */
function isFestivityPreview() {
  return new URLSearchParams(window.location.search).has("fete");
}

/**
 * Fermeture pendant un essai « ?fete=… » : retenue seulement pour cet onglet (sessionStorage),
 * pour ne pas masquer la vraie bannière le jour de la fête.
 */
function bannerStorage(): Storage {
  return isFestivityPreview() ? window.sessionStorage : window.localStorage;
}

function readDismissedBanner() {
  try {
    return bannerStorage().getItem(BANNER_KEY) ?? "";
  } catch {
    return "";
  }
}

function bannerKey(festivity: FestivityId | null) {
  return festivity ? `${festivity}-${getFestivityDate(festivity, new Date()).getFullYear()}` : "";
}

/**
 * Bannière de la fête en haut des pages : visible tant qu'elle n'a pas été fermée.
 * Fermée pour une fête et une année (« noel-2026 ») : elle revient à la fête suivante.
 */
export function useFestiveBanner(festivity: FestivityId | null) {
  const dismissed = useSyncExternalStore(subscribe, readDismissedBanner, () => "");
  const { enabled } = useFestiveDecorations();
  const key = bannerKey(festivity);
  const dismiss = () => {
    try {
      bannerStorage().setItem(BANNER_KEY, key);
    } catch {
      // Stockage indisponible : la bannière reviendra au prochain chargement
    }
    window.dispatchEvent(new Event(CHANGE_EVENT));
  };
  const restore = () => {
    try {
      window.localStorage.removeItem(BANNER_KEY);
      window.sessionStorage.removeItem(BANNER_KEY);
    } catch {
      // Stockage indisponible : rien à effacer
    }
    window.dispatchEvent(new Event(CHANGE_EVENT));
  };
  const closed = Boolean(festivity) && dismissed === key;
  return { visible: enabled && Boolean(festivity) && !closed, closed, dismiss, restore };
}

/** Générateur pseudo-aléatoire déterministe : même décor à chaque rendu. */
export function seededRandom(seed: number) {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type ParticleTheme = {
  count: number;
  glyphs: string[];
  minSize: number;
  maxSize: number;
  minDuration: number;
  maxDuration: number;
  colors?: string[];
  className?: string;
  spin?: boolean;
};

const THEMES: Record<FestivityId, ParticleTheme> = {
  noel: {
    count: 45,
    glyphs: ["❄", "❅", "•", "•"],
    minSize: 8,
    maxSize: 20,
    minDuration: 9,
    maxDuration: 18,
    className: "text-sky-300 dark:text-white drop-shadow-[0_0_2px_rgba(56,130,200,0.45)]",
  },
  "nouvel-an": {
    count: 40,
    glyphs: ["▬", "●", "◆", "★"],
    minSize: 7,
    maxSize: 13,
    minDuration: 7,
    maxDuration: 13,
    colors: ["#f59e0b", "#ef4444", "#3b82f6", "#10b981", "#a855f7", "#eab308"],
    spin: true,
  },
  vodun: {
    count: 18,
    glyphs: ["🥁", "🐚", "✦", "◆"],
    minSize: 14,
    maxSize: 24,
    minDuration: 12,
    maxDuration: 20,
    colors: ["#ffffff", "#dc2626", "#4f46e5"],
    className: "drop-shadow-[0_0_2px_rgba(0,0,0,0.35)]",
  },
  "saint-valentin": {
    count: 22,
    glyphs: ["❤", "❥", "♥"],
    minSize: 12,
    maxSize: 22,
    minDuration: 10,
    maxDuration: 18,
    colors: ["#f43f5e", "#ec4899", "#fb7185"],
  },
  paques: {
    count: 16,
    glyphs: ["🥚", "🐣", "🌷", "🐰"],
    minSize: 16,
    maxSize: 24,
    minDuration: 12,
    maxDuration: 20,
  },
  independance: {
    count: 42,
    glyphs: ["▬", "●", "◆", "★"],
    minSize: 7,
    maxSize: 14,
    minDuration: 7,
    maxDuration: 13,
    // Couleurs du drapeau béninois
    colors: ["#008751", "#fcd116", "#e8112d"],
    spin: true,
  },
  halloween: {
    count: 14,
    glyphs: ["🦇", "🎃", "🕸"],
    minSize: 16,
    maxSize: 26,
    minDuration: 12,
    maxDuration: 22,
  },
};

function FallingParticles({ festivity }: { festivity: FestivityId }) {
  const theme = THEMES[festivity];
  const particles = useMemo(() => {
    const random = seededRandom(festivity.length * 7919 + theme.count);
    return Array.from({ length: theme.count }, (_, index) => {
      const duration = theme.minDuration + random() * (theme.maxDuration - theme.minDuration);
      return {
        key: index,
        glyph: theme.glyphs[Math.floor(random() * theme.glyphs.length)],
        color: theme.colors?.[Math.floor(random() * theme.colors.length)],
        style: {
          left: `${random() * 100}%`,
          fontSize: `${theme.minSize + random() * (theme.maxSize - theme.minSize)}px`,
          opacity: 0.55 + random() * 0.4,
          animationDuration: `${duration}s`,
          // Délai négatif : les particules sont déjà réparties sur l'écran dès l'ouverture
          animationDelay: `-${random() * duration}s`,
          "--festive-sway": `${(random() * 2 - 1) * 60}px`,
          "--festive-spin": theme.spin ? `${(random() < 0.5 ? -1 : 1) * (360 + random() * 360)}deg` : "0deg",
        } as CSSProperties,
      };
    });
  }, [festivity, theme]);

  return (
    <>
      {particles.map((particle) => (
        <span
          key={particle.key}
          className={`festive-particle ${theme.className ?? ""}`}
          style={{ ...particle.style, color: particle.color }}
        >
          {particle.glyph}
        </span>
      ))}
    </>
  );
}

function ChristmasTree({ size, delay }: { size: number; delay: number }) {
  const lights = [
    { cx: 40, cy: 38, fill: "#ef4444" },
    { cx: 58, cy: 52, fill: "#facc15" },
    { cx: 30, cy: 62, fill: "#3b82f6" },
    { cx: 64, cy: 76, fill: "#ef4444" },
    { cx: 44, cy: 84, fill: "#facc15" },
    { cx: 24, cy: 88, fill: "#a855f7" },
  ];
  return (
    <svg width={size} height={size * 1.25} viewBox="0 0 88 110" aria-hidden className="festive-tree">
      <rect x="38" y="94" width="12" height="14" rx="2" fill="#7c4a1e" />
      <polygon points="44,12 70,50 18,50" fill="#15803d" />
      <polygon points="44,28 78,74 10,74" fill="#16a34a" />
      <polygon points="44,46 86,98 2,98" fill="#15803d" />
      <path d="M22 58 Q44 70 66 56 M14 84 Q44 96 74 80" stroke="#fde68a" strokeWidth="2" fill="none" opacity="0.8" />
      {lights.map((light, index) => (
        <circle
          key={index}
          cx={light.cx}
          cy={light.cy}
          r="3.4"
          fill={light.fill}
          className="festive-light"
          style={{ animationDelay: `${delay + index * 0.35}s` }}
        />
      ))}
      <polygon
        points="44,0 47.5,8 56,8.5 49.5,13.5 51.5,22 44,17.5 36.5,22 38.5,13.5 32,8.5 40.5,8"
        fill="#facc15"
        className="festive-star"
      />
    </svg>
  );
}

/** Drapeau du Bénin : bande verte verticale, jaune et rouge horizontales (proportions 3:2). */
export function BeninFlag({ width, pole = false, poleHeight = 110 }: { width: number; pole?: boolean; poleHeight?: number }) {
  const flag = (
    <svg width={width} height={(width * 2) / 3} viewBox="0 0 90 60" aria-hidden className="festive-flag">
      <rect x="0" y="0" width="36" height="60" fill="#008751" />
      <rect x="36" y="0" width="54" height="30" fill="#fcd116" />
      <rect x="36" y="30" width="54" height="30" fill="#e8112d" />
    </svg>
  );
  if (!pole) return flag;
  return (
    <div className="flex items-start">
      <div className="w-[3px] rounded-full bg-stone-500" style={{ height: poleHeight }} />
      {flag}
    </div>
  );
}

/** Décor de saison (neige et sapins à Noël, confettis au Nouvel An…), sans gêner les clics. */
export function SeasonalDecorations() {
  const { enabled } = useFestiveDecorations();
  const festivity = useActiveFestivity();
  // La bannière a déjà ses sapins et ses drapeaux : le coin supérieur droit reste libre pour son bouton Fermer
  const { visible: bannerVisible } = useFestiveBanner(festivity);
  if (!enabled || !festivity) return null;

  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 z-40 overflow-hidden">
      <FallingParticles festivity={festivity} />
      {festivity === "noel" ? (
        <>
          {/* Petits sapins dans le coin supérieur droit, au ras du bord pour gêner le moins possible l'en-tête */}
          {bannerVisible ? null : (
            <div className="absolute top-1 right-1 flex items-start gap-0.5 opacity-90">
              <ChristmasTree size={20} delay={1.2} />
              <ChristmasTree size={28} delay={0.3} />
            </div>
          )}
          <div className="absolute right-3 bottom-0 flex items-end gap-1 opacity-90">
            <ChristmasTree size={44} delay={0.6} />
            <ChristmasTree size={64} delay={0} />
          </div>
        </>
      ) : null}
      {festivity === "independance" ? (
        <>
          {bannerVisible ? null : (
            <div className="absolute top-1.5 right-1.5 opacity-90 shadow-sm">
              <BeninFlag width={30} />
            </div>
          )}
          <div className="absolute right-4 bottom-0 opacity-90">
            <BeninFlag width={60} pole />
          </div>
        </>
      ) : null}
    </div>
  );
}
