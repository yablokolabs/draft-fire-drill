import type { GameRecord, SeriesState, Side } from "./model";

export type Action = "ban" | "pick";
export interface Turn {
  index: number;
  side: Side;
  action: Action;
}

/** Tournament draft order: 6 bans, 6 picks, 4 bans, 4 picks. */
const ORDER: [Side, Action][] = [
  ["blue", "ban"], ["red", "ban"], ["blue", "ban"], ["red", "ban"], ["blue", "ban"], ["red", "ban"],
  ["blue", "pick"], ["red", "pick"], ["red", "pick"], ["blue", "pick"], ["blue", "pick"], ["red", "pick"],
  ["red", "ban"], ["blue", "ban"], ["red", "ban"], ["blue", "ban"],
  ["red", "pick"], ["blue", "pick"], ["blue", "pick"], ["red", "pick"],
];

export const DRAFT_ORDER: Turn[] = ORDER.map(([side, action], index) => ({ index, side, action }));

/** Champions that no team may pick in the game under test. */
export function lockedOut(previous: GameRecord[], fearless: boolean): Set<string> {
  const out = new Set<string>();
  if (!fearless) return out;
  for (const g of previous) for (const c of [...g.blue.picks, ...g.red.picks]) out.add(c);
  return out;
}

export function lockedOutFor(state: SeriesState): Set<string> {
  return lockedOut(state.previousGames.filter((g) => g.number < state.game), state.fearless);
}
