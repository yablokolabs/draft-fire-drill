/**
 * Turns imported series into what the drill needs: a champion-to-role table, each team's
 * pick/ban evidence, and Game 3 states with a plan built from the team's own history.
 * Only data from before a series is used for that series, so nothing leaks from the future.
 */
import type { GameRecord, Evidence, Role, RoleTable, SeriesState, DraftPlan } from "../model";
import { ROLES } from "../model";
import { lockedOut } from "../draft";
import type { ImportedSeries, ImportedTeamGame } from "./grid";

function permutations<T>(xs: readonly T[]): T[][] {
  if (xs.length <= 1) return [xs.slice()];
  return xs.flatMap((x, i) => permutations([...xs.slice(0, i), ...xs.slice(i + 1)]).map((p) => [x, ...p]));
}
const ROLE_PERMS = permutations(ROLES);
// League-wide champion history is more reliable than one team's listing order, so players count less.
const PLAYER_WEIGHT = 0.25;

/**
 * GRID usually lists players top, jungle, mid, bot, support, but not always. Re-assign each
 * game's roles by the order that best fits how often each champion and each player appear in
 * each role across the whole corpus. Lineups and pick orders are rewritten in place.
 */
export function normalizeRoles(series: ImportedSeries[]): void {
  const champ = new Map<string, number[]>();
  const player = new Map<string, number[]>();
  const add = (m: Map<string, number[]>, k: string, i: number) => {
    const a = m.get(k) ?? [0, 0, 0, 0, 0];
    a[i]++;
    m.set(k, a);
  };
  for (const s of series)
    for (const g of s.games)
      for (const t of [g.blue, g.red])
        t.players.forEach((p, i) => {
          if (p.champion) add(champ, p.champion, i);
          add(player, p.id, i);
        });
  const logp = (a: number[] | undefined, i: number) => {
    const total = (a ?? []).reduce((x, y) => x + y, 0);
    return Math.log(((a?.[i] ?? 0) + 0.5) / (total + 2.5));
  };
  for (const s of series)
    for (const g of s.games)
      for (const t of [g.blue, g.red]) {
        if (t.players.length !== 5) continue;
        let best = ROLES as readonly Role[];
        let bestScore = -Infinity;
        for (const perm of ROLE_PERMS) {
          let score = 0;
          perm.forEach((r, i) => {
            const ri = ROLES.indexOf(r);
            score += logp(champ.get(t.players[i].champion), ri) + PLAYER_WEIGHT * logp(player.get(t.players[i].id), ri);
          });
          if (score > bestScore) [bestScore, best] = [score, perm];
        }
        t.lineup = {};
        t.players.forEach((p, i) => p.champion && (t.lineup[best[i]] = p.champion));
        const roleOf = new Map(Object.entries(t.lineup).map(([r, c]) => [c, r as Role]));
        t.pickOrder = t.picks.map((c) => roleOf.get(c)).filter((r): r is Role => Boolean(r));
      }
}

export function roleTable(series: ImportedSeries[], minShare = 0.1, minGames = 2): RoleTable {
  const counts = new Map<string, Record<string, number>>();
  for (const s of series)
    for (const g of s.games)
      for (const t of [g.blue, g.red])
        for (const [r, c] of Object.entries(t.lineup)) {
          const m = counts.get(c) ?? {};
          m[r] = (m[r] ?? 0) + 1;
          counts.set(c, m);
        }
  const table: RoleTable = {};
  for (const [c, m] of counts) {
    const total = Object.values(m).reduce((a, b) => a + b, 0);
    const roles = ROLES.filter((r) => (m[r] ?? 0) >= minGames && (m[r] ?? 0) / total >= minShare);
    if (roles.length) table[c] = roles;
  }
  return table;
}

interface TeamGame {
  date: string;
  seriesId: string;
  game: ImportedTeamGame;
}

function teamGames(series: ImportedSeries[], team: string, before: string): TeamGame[] {
  const out: TeamGame[] = [];
  for (const s of series) {
    if (s.startedAt >= before) continue;
    for (const g of s.games)
      for (const t of [g.blue, g.red]) if (t.team === team) out.push({ date: s.startedAt.slice(0, 10), seriesId: s.id, game: t });
  }
  return out;
}

/** How often a team picked or banned each champion before a date. */
export function evidenceFor(series: ImportedSeries[], team: string, before: string): Evidence {
  const games = teamGames(series, team, before);
  const ev: Evidence = {};
  const bump = (c: string, kind: "picks" | "bans", date: string) => {
    const e = (ev[c] ??= { champion: c, picks: 0, bans: 0, games: games.length });
    e[kind]++;
    if (!e.first || date < e.first) e.first = date;
    if (!e.last || date > e.last) e.last = date;
  };
  for (const { date, game } of games) {
    for (const c of game.picks) bump(c, "picks", date);
    for (const c of game.bans) bump(c, "bans", date);
  }
  return ev;
}

/**
 * The draft sheet a team would bring if it planned only from what it has played: for each
 * role, its most-played champions there (up to `depth`), minus champions Fearless has
 * removed, in the role order it actually drafted in this game.
 */
export function historyPlan(
  series: ImportedSeries[],
  team: string,
  before: string,
  locked: Set<string>,
  pickOrder: Role[],
  depth = 3,
): DraftPlan | null {
  const games = teamGames(series, team, before);
  const options = {} as Record<Role, string[]>;
  for (const r of ROLES) {
    const freq = new Map<string, number>();
    for (const { game } of games) {
      const c = game.lineup[r];
      if (c && !locked.has(c)) freq.set(c, (freq.get(c) ?? 0) + 1);
    }
    options[r] = [...freq.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, depth).map(([c]) => c);
    if (!options[r].length) return null;
  }
  if (new Set(pickOrder).size !== 5) return null;
  return { name: `${team}: most-played by role (from ${games.length} earlier games)`, options, pickOrder };
}

export interface RealCase {
  series: ImportedSeries;
  state: SeriesState;
  plan: DraftPlan;
  evidence: Evidence;
  /** What the opponent actually picked and banned in this game, for comparison only. */
  actual: { opponentPicks: string[]; opponentBans: string[]; ourPicks: string[] };
}

/** Every Game 3 of a Fearless series, once from each team's side. */
export function game3Cases(series: ImportedSeries[], minHistory = 8): RealCase[] {
  const cases: RealCase[] = [];
  for (const s of series) {
    if (!s.valid || s.games.length < 3) continue;
    const prev = s.games.filter((g) => g.number < 3);
    const g3 = s.games.find((g) => g.number === 3);
    if (!g3 || prev.length !== 2) continue;
    const previousGames: GameRecord[] = prev.map((g) => ({
      number: g.number,
      blue: { team: g.blue.team, picks: g.blue.picks, bans: g.blue.bans },
      red: { team: g.red.team, picks: g.red.picks, bans: g.red.bans },
    }));
    const locked = lockedOut(previousGames, true);
    // Only Fearless series: no champion picked earlier may appear again in Game 3.
    if ([...g3.blue.picks, ...g3.red.picks].some((c) => locked.has(c))) continue;
    for (const [us, them] of [
      [g3.blue, g3.red],
      [g3.red, g3.blue],
    ] as const) {
      const plan = historyPlan(series, us.team, s.startedAt, locked, us.pickOrder);
      if (!plan) continue;
      const evidence = evidenceFor(series, them.team, s.startedAt);
      const sample = Object.values(evidence)[0]?.games ?? 0;
      if (sample < minHistory) continue;
      cases.push({
        series: s,
        state: {
          label: `${s.event}: ${s.teams.join(" vs ")} (${s.startedAt.slice(0, 10)}), Game 3`,
          fearless: true,
          previousGames,
          game: 3,
          us: { team: us.team, side: us.side },
          opponent: { team: them.team },
        },
        plan,
        evidence,
        actual: { opponentPicks: them.picks, opponentBans: them.bans, ourPicks: us.picks },
      });
    }
  }
  return cases;
}
