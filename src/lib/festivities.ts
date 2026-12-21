/** Fêtes décorées automatiquement quand elles approchent. */
export type FestivityId =
  | "noel"
  | "nouvel-an"
  | "vodun"
  | "saint-valentin"
  | "paques"
  | "independance"
  | "halloween";

export type Festivity = {
  id: FestivityId;
  label: string;
};

export const FESTIVITIES: Record<FestivityId, Festivity> = {
  noel: { id: "noel", label: "Noël" },
  "nouvel-an": { id: "nouvel-an", label: "Nouvel An" },
  vodun: { id: "vodun", label: "Fête du Vodun (Vodun Days)" },
  "saint-valentin": { id: "saint-valentin", label: "Saint-Valentin" },
  paques: { id: "paques", label: "Pâques" },
  independance: { id: "independance", label: "Fête de l'Indépendance du Bénin" },
  halloween: { id: "halloween", label: "Halloween" },
};

export function isFestivityId(value: string | null | undefined): value is FestivityId {
  return Boolean(value && value in FESTIVITIES);
}

/** Dimanche de Pâques (calendrier grégorien, algorithme de Meeus/Jones/Butcher). */
export function easterSunday(year: number) {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(year, month - 1, day);
}

function dayStart(date: Date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
}

const DAY_MS = 24 * 60 * 60 * 1000;

/** Jour principal d'une fête (25 décembre, 1er janvier, dimanche de Pâques…), la prochaine fois qu'il tombe. */
export function getFestivityDate(id: FestivityId, today: Date) {
  const start = dayStart(today);
  const on = (year: number) => {
    switch (id) {
      case "noel":
        return new Date(year, 11, 25);
      case "nouvel-an":
        return new Date(year, 0, 1);
      case "vodun":
        return new Date(year, 0, 10);
      case "saint-valentin":
        return new Date(year, 1, 14);
      case "paques":
        return easterSunday(year);
      case "independance":
        return new Date(year, 7, 1);
      case "halloween":
        return new Date(year, 9, 31);
    }
  };
  // Une fête passée depuis plus d'une semaine compte pour l'an prochain (Nouvel An vu en décembre…)
  const thisYear = on(today.getFullYear());
  return dayStart(thisYear) < start - 7 * DAY_MS ? on(today.getFullYear() + 1) : thisYear;
}

/** Jours restants avant le jour principal de la fête (0 le jour même, négatif s'il est passé). */
export function daysUntilFestivity(id: FestivityId, today: Date) {
  return Math.round((dayStart(getFestivityDate(id, today)) - dayStart(today)) / DAY_MS);
}

/**
 * Fête à décorer à cette date (heure locale), ou null.
 * Noël : du 1er au 26 décembre · Nouvel An : du 27 décembre au 2 janvier ·
 * Fête du Vodun : du 8 au 10 janvier · Saint-Valentin : du 10 au 14 février ·
 * Pâques : la semaine avant et le lundi · Indépendance du Bénin : du 28 juillet au 1er août ·
 * Halloween : du 25 au 31 octobre.
 */
export function getActiveFestivity(date: Date): FestivityId | null {
  const month = date.getMonth() + 1;
  const day = date.getDate();

  if (month === 12 && day <= 26) return "noel";
  if ((month === 12 && day >= 27) || (month === 1 && day <= 2)) return "nouvel-an";
  if (month === 1 && day >= 8 && day <= 10) return "vodun";
  if (month === 2 && day >= 10 && day <= 14) return "saint-valentin";
  if ((month === 7 && day >= 28) || (month === 8 && day === 1)) return "independance";
  if (month === 10 && day >= 25) return "halloween";

  const easter = dayStart(easterSunday(date.getFullYear()));
  const today = dayStart(date);
  if (today >= easter - 6 * DAY_MS && today <= easter + DAY_MS) return "paques";

  return null;
}
