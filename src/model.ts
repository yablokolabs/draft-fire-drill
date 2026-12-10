export const ROLES = ["top", "jungle", "mid", "bot", "support"] as const;
export type Role = (typeof ROLES)[number];
export type Side = "blue" | "red";

/** One finished game of the series: what each side picked and banned. */
export interface GameRecord {
  number: number;
  blue: { team: string; picks: string[]; bans: string[] };
  red: { team: string; picks: string[]; bans: string[] };
}

/** The state of a series just before the game under test starts. */
export interface SeriesState {
  label: string;
  /** "hard" Fearless: a champion picked in an earlier game is unavailable to both teams. */
  fearless: boolean;
  previousGames: GameRecord[];
  /** The game under test. */
  game: number;
  us: { team: string; side: Side };
  opponent: { team: string };
}

/**
 * A coach's draft plan, as it would sit on a draft sheet.
 * `options` lists each role's champions in order of preference.
 * `pickOrder` says which role is filled at each of our five pick slots.
 */
export interface DraftPlan {
  name: string;
  options: Record<Role, string[]>;
  pickOrder: Role[];
  /** Champions we intend to ban, in order, at our ban slots. */
  bans?: string[];
}

/** Which roles a champion can be played in. */
export type RoleTable = Record<string, Role[]>;

/** How often the opponent has picked or banned a champion. */
export interface ChampionEvidence {
  champion: string;
  picks: number;
  bans: number;
  /** Number of the opponent's games the counts come from. */
  games: number;
  first?: string;
  last?: string;
}

export type Evidence = Record<string, ChampionEvidence>;
