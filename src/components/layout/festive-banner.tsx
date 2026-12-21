"use client";

import { useMemo, type CSSProperties, type ReactNode } from "react";
import { X } from "lucide-react";
import { daysUntilFestivity, getFestivityDate, type FestivityId } from "@/lib/festivities";
import {
  BeninFlag,
  seededRandom,
  useActiveFestivity,
  useFestiveBanner,
} from "@/components/layout/seasonal-decorations";

/** Sapin enneigé (dessin original), branches chargées de neige. */
function SnowyPine({ height, tone = "#166534" }: { height: number; tone?: string }) {
  const tiers = [
    { apex: 4, base: 34, half: 15 },
    { apex: 18, base: 52, half: 21 },
    { apex: 34, base: 72, half: 27 },
  ];
  return (
    <svg width={(height * 60) / 84} height={height} viewBox="0 0 60 84" aria-hidden>
      <rect x="26" y="70" width="8" height="14" rx="1.5" fill="#5b3a1c" />
      {tiers.map(({ apex, base, half }, index) => {
        const h = base - apex;
        const y = (ratio: number) => apex + h * ratio;
        const x = (ratio: number) => 30 + half * ratio;
        return (
          <g key={index}>
            <polygon points={`30,${apex} ${x(1)},${base} ${x(-1)},${base}`} fill={index === 1 ? "#15803d" : tone} />
            {/* Neige sur le haut de chaque étage, bord inférieur ondulé */}
            <polygon
              points={`30,${apex} ${x(0.5)},${y(0.5)} ${x(0.3)},${y(0.42)} ${x(0.12)},${y(0.52)} ${x(-0.08)},${y(0.4)} ${x(-0.28)},${y(0.5)} ${x(-0.5)},${y(0.5)}`}
              fill="#f8fafc"
            />
            <ellipse cx={x(0.86)} cy={base - 1} rx="4" ry="1.8" fill="#f8fafc" />
            <ellipse cx={x(-0.86)} cy={base - 1} rx="4" ry="1.8" fill="#f8fafc" />
          </g>
        );
      })}
    </svg>
  );
}

/** Lampadaire ancien à lumière chaude, chapeau enneigé. */
function LampPost({ height }: { height: number }) {
  return (
    <svg width={(height * 28) / 90} height={height} viewBox="0 0 28 90" aria-hidden className="overflow-visible">
      <circle cx="14" cy="15" r="13" fill="#fde68a" opacity="0.35" className="festive-lamp-glow" />
      <rect x="12.5" y="24" width="3" height="60" fill="#1f2937" />
      <rect x="9" y="82" width="10" height="6" rx="1" fill="#1f2937" />
      <polygon points="7,10 21,10 18.5,24 9.5,24" fill="#1f2937" />
      <rect x="10.5" y="12.5" width="7" height="9.5" fill="#fde047" className="festive-lamp-glow" />
      <polygon points="5,10 23,10 14,3" fill="#1f2937" />
      <ellipse cx="14" cy="4.5" rx="7.5" ry="2.6" fill="#f8fafc" />
    </svg>
  );
}

/** Bouquet de feu d'artifice qui s'ouvre et s'éteint en boucle. */
function Firework({ size, color, delay }: { size: number; color: string; delay: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="-20 -20 40 40"
      aria-hidden
      className="festive-firework"
      style={{ animationDelay: `${delay}s` }}
    >
      {Array.from({ length: 12 }, (_, index) => {
        const angle = (index * Math.PI) / 6;
        return (
          <line
            key={index}
            x1={Math.cos(angle) * 5}
            y1={Math.sin(angle) * 5}
            x2={Math.cos(angle) * 17}
            y2={Math.sin(angle) * 17}
            stroke={color}
            strokeWidth="2"
            strokeLinecap="round"
          />
        );
      })}
      <circle r="2.5" fill={color} />
    </svg>
  );
}

function EmojiScene({ items }: { items: { glyph: string; size: number; lift?: number }[] }) {
  return (
    <div className="flex items-end gap-2 pb-2">
      {items.map((item, index) => (
        <span
          key={index}
          className="festive-bob leading-none drop-shadow-md"
          style={{ fontSize: item.size, marginBottom: item.lift ?? 0, animationDelay: `${index * 0.6}s` }}
        >
          {item.glyph}
        </span>
      ))}
    </div>
  );
}

type BannerTheme = {
  background: string;
  title: (year: number) => string;
  subtitle: (year: number) => string;
  /** Couleurs de la pastille du compte à rebours */
  chip: string;
  flakes: { glyphs: string[]; colors: string[]; count: number };
  /** Bande de neige au bas de la bannière */
  snow?: boolean;
  left: ReactNode;
  right: ReactNode;
};

const BANNERS: Record<FestivityId, BannerTheme> = {
  noel: {
    background: "linear-gradient(180deg, #1d4ed8 0%, #3b82f6 55%, #60a5fa 100%)",
    title: () => "Joyeux Noël !",
    subtitle: () => "Bonnes fêtes : révise au chaud, tes ressources t'attendent.",
    chip: "bg-red-600 text-white",
    flakes: { glyphs: ["❄", "•", "•", "❅"], colors: ["#ffffff"], count: 28 },
    snow: true,
    left: (
      <div className="flex items-end gap-1">
        <SnowyPine height={70} tone="#14532d" />
        <LampPost height={78} />
        <SnowyPine height={52} />
      </div>
    ),
    right: (
      <div className="flex items-end gap-1">
        <SnowyPine height={50} />
        <LampPost height={78} />
        <SnowyPine height={74} tone="#14532d" />
      </div>
    ),
  },
  "nouvel-an": {
    background: "linear-gradient(90deg, #1e1b4b 0%, #4c1d95 50%, #1e1b4b 100%)",
    title: (year) => `Bonne année ${year} !`,
    subtitle: () => "Plein de réussite dans tes projets, tes labos et tes certifs.",
    chip: "bg-amber-400 text-indigo-950",
    flakes: { glyphs: ["▬", "●", "★"], colors: ["#f59e0b", "#f472b6", "#60a5fa", "#34d399", "#fde047"], count: 30 },
    left: (
      <div className="flex items-start gap-2 pt-2">
        <Firework size={44} color="#fde047" delay={0} />
        <Firework size={30} color="#f472b6" delay={0.7} />
        <span className="self-end pb-2 text-3xl drop-shadow-md">🥂</span>
      </div>
    ),
    right: (
      <div className="flex items-start gap-2 pt-2">
        <span className="self-end pb-2 text-3xl drop-shadow-md">🎆</span>
        <Firework size={30} color="#60a5fa" delay={1.2} />
        <Firework size={44} color="#34d399" delay={0.4} />
      </div>
    ),
  },
  vodun: {
    background: "linear-gradient(90deg, #7f1d1d 0%, #9f1239 45%, #3730a3 100%)",
    title: () => "Bonne Fête du Vodun !",
    subtitle: () => "Vodun Days à Ouidah · le 10 janvier est férié au Bénin.",
    chip: "bg-white text-red-800",
    flakes: { glyphs: ["✦", "◆", "•"], colors: ["#ffffff", "#fca5a5", "#c7d2fe"], count: 20 },
    left: <EmojiScene items={[{ glyph: "🥁", size: 40 }, { glyph: "🐚", size: 26, lift: 6 }, { glyph: "🥁", size: 30 }]} />,
    right: <EmojiScene items={[{ glyph: "🐚", size: 26, lift: 6 }, { glyph: "🥁", size: 40 }, { glyph: "🐚", size: 24 }]} />,
  },
  "saint-valentin": {
    background: "linear-gradient(90deg, #9d174d 0%, #db2777 50%, #f472b6 100%)",
    title: () => "Joyeuse Saint-Valentin !",
    subtitle: () => "Prends soin de ceux que tu aimes… et de tes révisions.",
    chip: "bg-white text-pink-700",
    flakes: { glyphs: ["❤", "♥"], colors: ["#ffffff", "#fecdd3", "#fda4af"], count: 22 },
    left: <EmojiScene items={[{ glyph: "💝", size: 38 }, { glyph: "🌹", size: 28, lift: 4 }]} />,
    right: <EmojiScene items={[{ glyph: "💌", size: 28, lift: 4 }, { glyph: "💝", size: 38 }]} />,
  },
  paques: {
    background: "linear-gradient(90deg, #166534 0%, #15803d 50%, #4d7c0f 100%)",
    title: () => "Joyeuses Pâques !",
    subtitle: () => "Bon week-end prolongé, et bonne chasse aux œufs.",
    chip: "bg-yellow-300 text-green-900",
    flakes: { glyphs: ["✿", "•", "❀"], colors: ["#fef08a", "#fbcfe8", "#ffffff"], count: 18 },
    left: <EmojiScene items={[{ glyph: "🐰", size: 40 }, { glyph: "🥚", size: 24 }, { glyph: "🌷", size: 30 }]} />,
    right: <EmojiScene items={[{ glyph: "🌷", size: 30 }, { glyph: "🐣", size: 30 }, { glyph: "🥚", size: 24 }]} />,
  },
  independance: {
    background: "linear-gradient(90deg, #065f46 0%, #047857 50%, #065f46 100%)",
    title: () => "Bonne fête de l'Indépendance !",
    subtitle: (year) => `1er août : le Bénin célèbre ses ${year - 1960} ans d'indépendance.`,
    chip: "bg-[#fcd116] text-[#7a1010]",
    flakes: { glyphs: ["▬", "●", "★"], colors: ["#22c55e", "#fcd116", "#e8112d"], count: 30 },
    left: (
      <div className="flex items-end gap-3 pb-1">
        <BeninFlag width={42} pole poleHeight={68} />
      </div>
    ),
    right: (
      <div className="flex items-end gap-3 pb-1">
        <BeninFlag width={42} pole poleHeight={68} />
      </div>
    ),
  },
  halloween: {
    background: "linear-gradient(90deg, #1c1917 0%, #431407 50%, #7c2d12 100%)",
    title: () => "Joyeux Halloween !",
    subtitle: () => "Attention aux paquets fantômes sur le réseau…",
    chip: "bg-orange-500 text-stone-950",
    flakes: { glyphs: ["🦇", "•"], colors: ["#fdba74", "#a8a29e"], count: 12 },
    left: <EmojiScene items={[{ glyph: "🎃", size: 40 }, { glyph: "🕸", size: 28, lift: 18 }]} />,
    right: <EmojiScene items={[{ glyph: "👻", size: 30, lift: 10 }, { glyph: "🎃", size: 40 }]} />,
  },
};

function countdownLabel(days: number) {
  if (days > 1) return `Dans ${days} jours`;
  if (days === 1) return "C'est demain !";
  if (days === 0) return "C'est aujourd'hui !";
  return null;
}

function BannerFlakes({ festivity }: { festivity: FestivityId }) {
  const { flakes } = BANNERS[festivity];
  const items = useMemo(() => {
    const random = seededRandom(festivity.length * 104729 + flakes.count);
    return Array.from({ length: flakes.count }, (_, index) => {
      const duration = 4 + random() * 5;
      return {
        key: index,
        glyph: flakes.glyphs[Math.floor(random() * flakes.glyphs.length)],
        style: {
          left: `${random() * 100}%`,
          fontSize: `${6 + random() * 8}px`,
          color: flakes.colors[Math.floor(random() * flakes.colors.length)],
          opacity: 0.5 + random() * 0.5,
          animationDuration: `${duration}s`,
          animationDelay: `-${random() * duration}s`,
          "--festive-sway": `${(random() * 2 - 1) * 18}px`,
        } as CSSProperties,
      };
    });
  }, [festivity, flakes]);

  return (
    <div aria-hidden className="pointer-events-none absolute inset-0">
      {items.map((item) => (
        <span key={item.key} className="festive-banner-flake" style={item.style}>
          {item.glyph}
        </span>
      ))}
    </div>
  );
}

/** Bannière de fête en haut des pages (sapins et neige à Noël, feux d'artifice au Nouvel An…). */
export function FestiveBanner() {
  const festivity = useActiveFestivity();
  const { visible, dismiss } = useFestiveBanner(festivity);
  if (!festivity || !visible) return null;

  const theme = BANNERS[festivity];
  const today = new Date();
  const year = getFestivityDate(festivity, today).getFullYear();
  const countdown = countdownLabel(daysUntilFestivity(festivity, today));

  return (
    <section
      aria-label={theme.title(year)}
      className="festive-banner relative isolate h-20 shrink-0 overflow-hidden text-white md:h-24"
      style={{ background: theme.background }}
    >
      <BannerFlakes festivity={festivity} />

      <div aria-hidden className="pointer-events-none absolute bottom-0 left-2 hidden sm:block md:left-6">
        {theme.left}
      </div>
      <div aria-hidden className="pointer-events-none absolute right-10 bottom-0 hidden sm:block md:right-14">
        {theme.right}
      </div>

      {theme.snow ? (
        <svg
          aria-hidden
          className="pointer-events-none absolute inset-x-0 bottom-0 h-4 w-full md:h-5"
          viewBox="0 0 1200 40"
          preserveAspectRatio="none"
        >
          <path
            d="M0 22 Q60 8 130 18 T270 16 T420 20 T560 12 T700 20 T850 14 T1000 20 T1120 12 T1200 18 V40 H0 Z"
            fill="#f8fafc"
          />
        </svg>
      ) : null}

      <div className="relative z-[1] flex h-full items-center justify-center gap-3 px-12 pb-2 text-center sm:px-40 md:gap-6 md:px-64">
        <div className="min-w-0">
          <p className="truncate font-heading text-lg font-extrabold tracking-tight drop-shadow-[0_2px_2px_rgba(0,0,0,0.35)] md:text-2xl">
            {theme.title(year)}
          </p>
          <p className="hidden truncate text-xs text-white/90 drop-shadow sm:block md:text-sm">{theme.subtitle(year)}</p>
        </div>
        {countdown ? (
          <span
            className={`relative shrink-0 rounded-lg px-3 py-1.5 text-xs font-bold shadow-md md:text-sm ${theme.chip}`}
          >
            {/* Petite couche de neige sur la pastille, à Noël */}
            {theme.snow ? (
              <>
                <span aria-hidden className="absolute -top-1 right-3 left-0.5 h-2.5 rounded-t-lg rounded-b-md bg-slate-50" />
                <span aria-hidden className="absolute top-0.5 left-4 size-2 rounded-full bg-slate-50" />
              </>
            ) : null}
            <span className="relative">{countdown}</span>
          </span>
        ) : null}
      </div>

      <button
        type="button"
        onClick={dismiss}
        className="absolute top-2 right-2 z-[2] inline-flex size-7 items-center justify-center rounded-full bg-black/20 text-white/90 transition hover:bg-black/40 hover:text-white focus-visible:ring-2 focus-visible:ring-white focus-visible:outline-none"
        aria-label="Fermer la bannière"
        title="Fermer la bannière (elle reviendra à la prochaine fête)"
      >
        <X className="size-4" />
      </button>
    </section>
  );
}
