// Utilitaires de dates et semaines ISO en français pour Accueil Midi-Voirets
// Jours d'ouverture : Lundi (1), Mardi (2), Jeudi (4), Vendredi (5)

const MONTHS_FR_FULL = [
  'janvier',
  'février',
  'mars',
  'avril',
  'mai',
  'juin',
  'juillet',
  'août',
  'septembre',
  'octobre',
  'novembre',
  'décembre',
];

const MONTHS_FR_SHORT = [
  'janv.',
  'févr.',
  'mars',
  'avr.',
  'mai',
  'juin',
  'juil.',
  'août',
  'sept.',
  'oct.',
  'nov.',
  'déc.',
];

const WEEKDAY_FR_FULL: Record<number, string> = {
  0: 'Dimanche',
  1: 'Lundi',
  2: 'Mardi',
  3: 'Mercredi',
  4: 'Jeudi',
  5: 'Vendredi',
  6: 'Samedi',
};

const WEEKDAY_FR_SHORT: Record<number, string> = {
  0: 'DIM',
  1: 'LUN',
  2: 'MAR',
  3: 'MER',
  4: 'JEU',
  5: 'VEN',
  6: 'SAM',
};

const WEEKDAY_FR_ABBR: Record<number, string> = {
  0: 'dim.',
  1: 'lun.',
  2: 'mar.',
  3: 'mer.',
  4: 'jeu.',
  5: 'ven.',
  6: 'sam.',
};

export interface WeekDayMeta {
  date: string; // YYYY-MM-DD
  shortDay: string; // LUN, MAR, JEU, VEN
  dayNum: string; // 11
  labelFr: string; // Lundi 11 janv.
  fullLabelFr: string; // Lundi 11 janvier 2027
  fullBanner: string; // LUNDI 11 JANVIER 2027
  deadlineShort: string; // À valider avant ven. 8 janv. 18h00
}

export interface IsoWeekInfo {
  weekNumber: number;
  isoYear: number;
  monthLabelFr: string; // ex: Janvier 2027
  rangeLabelFr: string; // ex: 11 – 15 janv. 2027
}

export interface CalendarCell {
  date: string; // YYYY-MM-DD
  dayNum: number;
  inCurrentMonth: boolean;
  isOpenDay: boolean;
  isToday: boolean;
}

function pad2(n: number): string {
  return n < 10 ? `0${n}` : String(n);
}

/**
 * Formate une Date locale en YYYY-MM-DD
 */
export function toLocalIsoDate(date: Date = new Date()): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

/**
 * Formate une Date UTC en YYYY-MM-DD
 */
export function toUtcIsoDate(date: Date): string {
  return `${date.getUTCFullYear()}-${pad2(date.getUTCMonth() + 1)}-${pad2(date.getUTCDate())}`;
}

/**
 * Formate une date ISO YYYY-MM-DD en JJ-MM-AAAA (ex: "2027-01-11" -> "11-01-2027")
 */
export function formatDateDmy(dateIso: string): string {
  const parts = dateIso.split('-');
  if (parts.length !== 3) return dateIso;
  const [year, month, day] = parts;
  return `${day}-${month}-${year}`;
}

/**
 * Convertit une date JJ-MM-AAAA (ou JJ/MM/AAAA, JJ.MM.AAAA) en ISO YYYY-MM-DD.
 * Retourne null si la date est invalide (ex: 31-02-2027).
 */
export function parseDateDmyToIso(dmyInput: string): string | null {
  const cleaned = dmyInput.trim();
  const match = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/.exec(cleaned);
  if (!match) return null;

  const day = Number(match[1]);
  const month = Number(match[2]);
  const year = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;

  const check = new Date(Date.UTC(year, month - 1, day));
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    return null;
  }

  return `${year}-${pad2(month)}-${pad2(day)}`;
}

/**
 * Convertit YYYY-MM-DD en Date UTC (00:00:00Z) pour des calculs sans décalage horaire
 */
export function parseIsoDateUtc(dateIso: string): Date {
  const [y, m, d] = dateIso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

/**
 * Ajoute un nombre de jours (positif ou négatif) à une date YYYY-MM-DD
 */
export function addDaysIso(dateIso: string, deltaDays: number): string {
  const d = parseIsoDateUtc(dateIso);
  d.setUTCDate(d.getUTCDate() + deltaDays);
  return toUtcIsoDate(d);
}

/**
 * Ajoute un nombre de mois à une date YYYY-MM-DD
 */
export function addMonthsIso(dateIso: string, deltaMonths: number): string {
  const [y, m, day] = dateIso.split('-').map(Number);
  const targetMonthIndex = m - 1 + deltaMonths;
  const targetYear = y + Math.floor(targetMonthIndex / 12);
  const normalizedMonth = ((targetMonthIndex % 12) + 12) % 12;
  const lastDayOfMonth = new Date(Date.UTC(targetYear, normalizedMonth + 1, 0)).getUTCDate();
  const clampedDay = Math.min(day, lastDayOfMonth);
  return `${targetYear}-${pad2(normalizedMonth + 1)}-${pad2(clampedDay)}`;
}

/**
 * Vérifie si la date YYYY-MM-DD est un jour d'ouverture (Lun, Mar, Jeu, Ven)
 */
export function isOpenCafeteriaDayIso(dateIso: string): boolean {
  const dow = parseIsoDateUtc(dateIso).getUTCDay();
  return dow === 1 || dow === 2 || dow === 4 || dow === 5;
}

/**
 * Retourne le lundi (YYYY-MM-DD) de la semaine ISO contenant dateIso
 */
export function getMondayOfWeekIso(dateIso: string): string {
  const d = parseIsoDateUtc(dateIso);
  const dow = d.getUTCDay(); // 0=Dim, 1=Lun, ..., 6=Sam
  const diffToMonday = dow === 0 ? -6 : 1 - dow;
  d.setUTCDate(d.getUTCDate() + diffToMonday);
  return toUtcIsoDate(d);
}

/**
 * Retourne le vendredi (YYYY-MM-DD) de la semaine ISO contenant dateIso
 */
export function getFridayOfWeekIso(dateIso: string): string {
  return addDaysIso(getMondayOfWeekIso(dateIso), 4);
}

/**
 * Retourne la date d'ouverture initiale à afficher :
 * aujourd'hui si c'est un jour d'ouverture (Lun, Mar, Jeu, Ven),
 * sinon le prochain jour d'ouverture à venir.
 */
export function getInitialOpenDate(now: Date = new Date()): string {
  let cursor = toLocalIsoDate(now);
  for (let i = 0; i < 7; i++) {
    if (isOpenCafeteriaDayIso(cursor)) {
      return cursor;
    }
    cursor = addDaysIso(cursor, 1);
  }
  return cursor;
}

/**
 * Génère les métadonnées françaises complètes pour une date YYYY-MM-DD
 */
export function getDayMeta(dateIso: string): WeekDayMeta {
  const d = parseIsoDateUtc(dateIso);
  const year = d.getUTCFullYear();
  const monthIdx = d.getUTCMonth();
  const day = d.getUTCDate();
  const dow = d.getUTCDay();

  const weekdayFull = WEEKDAY_FR_FULL[dow] ?? 'Jour';
  const shortDay = WEEKDAY_FR_SHORT[dow] ?? 'JOUR';
  const monthFull = MONTHS_FR_FULL[monthIdx] ?? '';
  const monthShort = MONTHS_FR_SHORT[monthIdx] ?? '';

  let deadlineShort = 'Cafétéria fermée';
  if (dow === 1 || dow === 2) {
    const deadlineIso = addDaysIso(dateIso, dow === 1 ? -3 : -4);
    const dlDate = parseIsoDateUtc(deadlineIso);
    const dlDay = dlDate.getUTCDate();
    const dlMonth = MONTHS_FR_SHORT[dlDate.getUTCMonth()];
    deadlineShort = `À valider avant ${WEEKDAY_FR_ABBR[5]} ${dlDay} ${dlMonth} 18h00`;
  } else if (dow === 4 || dow === 5) {
    const deadlineIso = addDaysIso(dateIso, dow === 4 ? -1 : -2);
    const dlDate = parseIsoDateUtc(deadlineIso);
    const dlDay = dlDate.getUTCDate();
    const dlMonth = MONTHS_FR_SHORT[dlDate.getUTCMonth()];
    deadlineShort = `À valider avant ${WEEKDAY_FR_ABBR[3]} ${dlDay} ${dlMonth} 18h00`;
  }

  return {
    date: dateIso,
    shortDay,
    dayNum: String(day),
    labelFr: `${weekdayFull} ${day} ${monthShort}`,
    fullLabelFr: `${weekdayFull} ${day} ${monthFull} ${year}`,
    fullBanner: `${weekdayFull.toUpperCase()} ${day} ${monthFull.toUpperCase()} ${year}`,
    deadlineShort,
  };
}

/**
 * Retourne les 4 jours d'ouverture (Lun, Mar, Jeu, Ven) de la semaine contenant anchorDateIso
 */
export function getWeekOpenDates(anchorDateIso: string): WeekDayMeta[] {
  const monday = getMondayOfWeekIso(anchorDateIso);
  const offsets = [0, 1, 3, 4]; // Lundi, Mardi, Jeudi, Vendredi
  return offsets.map((offset) => getDayMeta(addDaysIso(monday, offset)));
}

/**
 * Décale la date de deltaWeeks semaines tout en garantissant un jour d'ouverture
 */
export function shiftWeekIso(dateIso: string, deltaWeeks: number): string {
  const shifted = addDaysIso(dateIso, deltaWeeks * 7);
  if (isOpenCafeteriaDayIso(shifted)) {
    return shifted;
  }
  return getMondayOfWeekIso(shifted);
}

/**
 * Calcule le numéro de semaine ISO (1-53) et le libellé de la semaine en français
 */
export function getIsoWeekInfo(dateIso: string): IsoWeekInfo {
  const d = parseIsoDateUtc(dateIso);
  const dayNum = d.getUTCDay() || 7; // 1..7 (Lundi..Dimanche)
  // Le jeudi de la semaine détermine l'année ISO et le numéro de semaine ISO
  const thursday = new Date(d.getTime());
  thursday.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const isoYear = thursday.getUTCFullYear();
  const yearStart = new Date(Date.UTC(isoYear, 0, 1));
  const weekNumber = Math.ceil(((thursday.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);

  const mondayIso = getMondayOfWeekIso(dateIso);
  const fridayIso = getFridayOfWeekIso(dateIso);
  const monDate = parseIsoDateUtc(mondayIso);
  const friDate = parseIsoDateUtc(fridayIso);

  const monDay = monDate.getUTCDate();
  const friDay = friDate.getUTCDate();
  const monMonthIdx = monDate.getUTCMonth();
  const friMonthIdx = friDate.getUTCMonth();
  const monYear = monDate.getUTCFullYear();
  const friYear = friDate.getUTCFullYear();

  const capFirst = (s: string) => (s ? s[0].toUpperCase() + s.slice(1) : s);

  let monthLabelFr: string;
  let rangeLabelFr: string;

  if (monYear !== friYear) {
    monthLabelFr = `${capFirst(MONTHS_FR_SHORT[monMonthIdx])} ${monYear} / ${capFirst(
      MONTHS_FR_SHORT[friMonthIdx]
    )} ${friYear}`;
    rangeLabelFr = `${monDay} ${MONTHS_FR_SHORT[monMonthIdx]} ${monYear} – ${friDay} ${MONTHS_FR_SHORT[friMonthIdx]} ${friYear}`;
  } else if (monMonthIdx !== friMonthIdx) {
    monthLabelFr = `${capFirst(MONTHS_FR_SHORT[monMonthIdx])} / ${capFirst(
      MONTHS_FR_SHORT[friMonthIdx]
    )} ${friYear}`;
    rangeLabelFr = `${monDay} ${MONTHS_FR_SHORT[monMonthIdx]} – ${friDay} ${MONTHS_FR_SHORT[friMonthIdx]} ${friYear}`;
  } else {
    monthLabelFr = `${capFirst(MONTHS_FR_FULL[monMonthIdx])} ${monYear}`;
    rangeLabelFr = `${monDay} – ${friDay} ${MONTHS_FR_SHORT[monMonthIdx]} ${monYear}`;
  }

  return {
    weekNumber,
    isoYear,
    monthLabelFr,
    rangeLabelFr,
  };
}

/**
 * Retourne le titre du mois en français (ex: "Janvier 2027")
 */
export function getMonthTitleFr(year: number, monthIndex0: number): string {
  const m = MONTHS_FR_FULL[monthIndex0] ?? '';
  return `${m ? m[0].toUpperCase() + m.slice(1) : ''} ${year}`;
}

/**
 * Construit la grille mensuelle (semaines commençant le lundi) pour le sélecteur de calendrier
 */
export function getMonthCalendarGrid(
  year: number,
  monthIndex0: number,
  todayIso: string
): CalendarCell[][] {
  const firstOfMonth = new Date(Date.UTC(year, monthIndex0, 1));
  const firstDow = firstOfMonth.getUTCDay(); // 0=Dim..6=Sam
  const leadingDays = firstDow === 0 ? 6 : firstDow - 1;

  const daysInMonth = new Date(Date.UTC(year, monthIndex0 + 1, 0)).getUTCDate();
  const totalCells = Math.ceil((leadingDays + daysInMonth) / 7) * 7;

  const startDate = new Date(Date.UTC(year, monthIndex0, 1 - leadingDays));
  const weeks: CalendarCell[][] = [];

  for (let i = 0; i < totalCells; i += 7) {
    const row: CalendarCell[] = [];
    for (let j = 0; j < 7; j++) {
      const cellDate = new Date(startDate.getTime());
      cellDate.setUTCDate(startDate.getUTCDate() + i + j);
      const iso = toUtcIsoDate(cellDate);
      row.push({
        date: iso,
        dayNum: cellDate.getUTCDate(),
        inCurrentMonth:
          cellDate.getUTCFullYear() === year && cellDate.getUTCMonth() === monthIndex0,
        isOpenDay: isOpenCafeteriaDayIso(iso),
        isToday: iso === todayIso,
      });
    }
    weeks.push(row);
  }

  return weeks;
}

/**
 * Génère un UUID v4 valide (compatible PostgreSQL / Supabase uuid)
 */
export function generateUuid(): string {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}
