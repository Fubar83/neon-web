// Daily streaks: finishing the daily challenge on days in a row builds a streak. With 7 or more you can
// spend it on a bonus for the rest of the day. Each weekday always has the same bonus, for everyone (UTC):
// to get Wednesday's +20% damage, keep the streak going until a Wednesday and activate it then. Spending
// the streak starts a new one.
import { dailyLevel } from "./game";
import { getItem, setItem } from "./store";

export type DayBonus = "damage" | "shop" | "fire" | "life" | "shield" | "coins" | "weapon";
export const BONUS_NAME: Record<DayBonus, string> = {
  damage: "+20% DAMAGE", shop: "SHOP 25% CHEAPER", fire: "+15% FIRE RATE", life: "+1 LIFE",
  shield: "START WITH SHIELD x3", coins: "+30% COINS", weapon: "START AT WEAPON LEVEL 2",
};
/** Each weekday's bonus, Monday first. */
export const WEEKDAY_BONUS: DayBonus[] = ["shop", "coins", "damage", "shield", "fire", "weapon", "life"];
export const WEEKDAY_NAME = ["MON", "TUE", "WED", "THU", "FRI", "SAT", "SUN"];
/** Days in a row needed before a bonus can be activated. */
export const STREAK_NEEDED = 7;

const DAY_MS = 86400000;
/** Days since 1 Jan 1970 (UTC). */
export const dayNumber = (d = new Date()) => Math.floor(d.getTime() / DAY_MS);
/** 0 = Monday ... 6 = Sunday (1 Jan 1970 was a Thursday). */
export const weekday = (day: number) => (day + 3) % 7;
export const bonusOn = (day: number) => WEEKDAY_BONUS[weekday(day)];

const doneKey = (day: number) => `neon.dailydone.${dailyLevel(new Date(day * DAY_MS)).id}`;
/** Was that day's daily challenge finished (on this device)? */
export function dayDone(day: number) { return getItem(doneKey(day)) === "1"; }
export function markDone(levelId: string) { setItem(`neon.dailydone.${levelId}`, "1"); }

/** Days in a row with the daily finished, up to today (or yesterday, if today's isn't done yet - the
 *  streak is still alive until today ends). Days up to the last time a streak was spent don't count. */
export function streak(today = dayNumber()) {
  const spent = Number(getItem("neon.streakspent") ?? -1);
  let d = dayDone(today) ? today : today - 1, n = 0;
  while (d > spent && dayDone(d)) { n++; d--; }
  return n;
}

/** The bonus activated for today, if any. */
export function activeBonus(today = dayNumber()): DayBonus | null {
  const [day, kind] = (getItem("neon.daybonus") ?? "").split(":");
  return Number(day) === today && kind in BONUS_NAME ? (kind as DayBonus) : null;
}

export const canActivate = (today = dayNumber()) => streak(today) >= STREAK_NEEDED && !activeBonus(today);

/** Spend the streak on today's bonus (for every run until the day ends). */
export function activate(today = dayNumber()): DayBonus | null {
  if (!canActivate(today)) return null;
  const b = bonusOn(today);
  setItem("neon.daybonus", `${today}:${b}`);
  setItem("neon.streakspent", String(today));
  return b;
}
