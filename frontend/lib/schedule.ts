// Reads a schedule that was typed or pasted as text, one session on a line:
// "Jan 5, 6:00 AM, rowing, 90 min, easy, Steady state". The date comes first. The rest
// can be in any order, and what isn't recognized becomes the title.

import { addDays } from "@/lib/training";
import type { TeamSessionInput } from "@/lib/types";

export type ScheduleLine = {
  text: string;
  session: TeamSessionInput | null;
  // Why the line can't be used.
  problem: string;
};

const MONTHS = "jan feb mar apr may jun jul aug sep oct nov dec".split(" ");

const TYPES: [RegExp, string][] = [
  [/^(row|rowing|erg|ergs)$/, "rowing"],
  [/^(run|running)$/, "running"],
  [/^(bike|biking|ride|cycling)$/, "biking"],
  [/^(lift|lifting|weights)$/, "lifting"],
  [/^(recovery|yoga|stretching)$/, "recovery"],
  [/^(off|day off|rest|rest day)$/, "off"],
];

const EFFORTS: [RegExp, number][] = [
  [/^easy$/, 3],
  [/^(medium|moderate)$/, 5],
  [/^hard$/, 7],
  [/^(test|race)$/, 9],
];

function find<T>(choices: [RegExp, T][], text: string): T | undefined {
  return choices.find(([pattern]) => pattern.test(text))?.[1];
}

// "6 am", "6:30pm" or "18:30" as "18:30", or null.
function readClock(text: string): string | null {
  const found = text.match(/^(\d{1,2})(?::([0-5]\d))?\s*([ap])\.?m\.?$/) ??
    text.match(/^(\d{1,2}):([0-5]\d)$/);
  if (!found) return null;
  const [, hours, minutes = "00", half] = found;
  if (half ? +hours < 1 || +hours > 12 : +hours > 23) return null;
  const hour = half ? (+hours % 12) + (half === "p" ? 12 : 0) : +hours;
  return `${String(hour).padStart(2, "0")}:${minutes}`;
}

// "2027-01-05" for a real day, or null.
function toDay(year: number, month: number, date: number): string | null {
  const day = new Date(Date.UTC(year, month - 1, date));
  return day.getUTCMonth() === month - 1 && day.getUTCDate() === date
    ? day.toISOString().slice(0, 10)
    : null;
}

// Takes the date off the front of a line. A date without a year is the one
// from two months ago up to ten months ahead.
function readDate(line: string, today: string): [string | null, string] {
  const text = line.replace(
    /^(mon|tues?|wed(nes)?|thu(rs?)?|fri|sat(ur)?|sun)(day)?\b[.,]?\s*/i,
    ""
  );

  const full = text.match(/^(\d{4})-(\d{1,2})-(\d{1,2})\b/);
  if (full) {
    const [found, year, month, date] = full;
    return [toDay(+year, +month, +date), text.slice(found.length)];
  }

  const named = text.match(/^(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)(?:uary|ruary|ch|il|e|y|ust|t|tember|ober|ember)?\.?\s+(\d{1,2})(?:st|nd|rd|th)?\b/i);
  const numbers = text.match(/^(\d{1,2})\/(\d{1,2})\b/);
  const found = named ?? numbers;
  if (!found) return [null, text];
  const month = named
    ? MONTHS.indexOf(named[1].toLowerCase()) + 1
    : Number(found[1]);
  const rest = text.slice(found[0].length);

  const earliest = addDays(today, -60);
  const year = Number(earliest.slice(0, 4));
  const day = [year, year + 1]
    .map((y) => toDay(y, month, Number(found[2])))
    .find((d) => d && d >= earliest);
  return [day ?? null, rest];
}

function readLine(text: string, today: string): ScheduleLine {
  const fail = (problem: string) => ({ text, session: null, problem });
  const [day, rest] = readDate(text, today);
  if (!day) return fail("Start with a date, like Jan 5");

  let type: string | undefined;
  let minutes: number | null = null;
  let rpe: number | null = null;
  let start: string | null = null;
  let own = false;
  const title: string[] = [];

  for (const part of rest.split(/[,\t]/).map((p) => p.trim())) {
    const word = part.toLowerCase();
    const length = word.match(/^(\d+(?:\.\d+)?)\s*(min|mins|minutes|h|hr|hrs|hours?)$/);
    const effort = word.match(/^rpe\s*(\d+(?:\.\d+)?)$/);
    if (!word) continue;
    if (!type && find(TYPES, word)) type = find(TYPES, word);
    else if (!rpe && find(EFFORTS, word)) rpe = find(EFFORTS, word) ?? null;
    else if (length) minutes = Number(length[1]) * (length[2][0] === "h" ? 60 : 1);
    else if (!start && readClock(word)) start = readClock(word);
    else if (effort) rpe = Number(effort[1]);
    else if (/^(me|mine|own)$/.test(word)) own = true;
    else title.push(part);
  }

  if (!type) return fail("Add a type: rowing, running, biking, lifting or off");
  if (minutes !== null && (minutes <= 0 || minutes > 1440)) {
    return fail("Check the length");
  }
  if (rpe !== null && (rpe < 1 || rpe > 10)) return fail("RPE goes from 1 to 10");
  if (title.join(", ").length > 100) return fail("Shorten the description");

  const off = type === "off";
  return {
    text,
    problem: "",
    session: {
      session_date: day,
      workout_type: type,
      title: title.join(", ") || null,
      minutes: off ? null : minutes,
      rpe: off ? null : rpe,
      start_time: off ? null : start,
      is_own: own,
    },
  };
}

export function readSchedule(text: string, today: string): ScheduleLine[] {
  return text
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => readLine(line, today));
}
