/**
 * Importer for GRID League of Legends series feeds (zstd-compressed JSON Lines, one file per
 * series). Data stays where it is: point GRID_DATA_DIR at a local folder that holds
 * `lol/series.csv` and the feed files it lists. Nothing here writes match data into this repo.
 */
import { ROLES, type Role, type Side } from "../model";

export interface ImportedTeamGame {
  teamId: string;
  team: string;
  side: Side;
  won: boolean;
  /** Champions in draft order. */
  picks: string[];
  bans: string[];
  /** Champion played in each role (GRID lists players top, jungle, mid, bot, support). */
  lineup: Partial<Record<Role, string>>;
  /** Roles in the order this team filled them during the draft. */
  pickOrder: Role[];
  /** Players as GRID lists them, with the champion each played. */
  players: { id: string; champion: string }[];
}

export interface ImportedGame {
  number: number;
  blue: ImportedTeamGame;
  red: ImportedTeamGame;
}

export interface ImportedSeries {
  id: string;
  event: string;
  startedAt: string;
  teams: string[];
  valid: boolean;
  games: ImportedGame[];
}

interface GridDraftAction {
  sequenceNumber: number | string;
  type: "pick" | "ban";
  drafter: { id: string };
  draftable: { name: string };
}

interface GridTeam {
  id: string;
  name: string;
  side: Side;
  won?: boolean;
  players: { id: string; character?: { name?: string } }[];
}

interface GridGame {
  sequenceNumber: number;
  finished?: boolean;
  draftActions?: GridDraftAction[];
  teams: GridTeam[];
}

export function dataDir(): string {
  const dir = process.env.GRID_DATA_DIR;
  if (!dir) throw new Error("Set GRID_DATA_DIR to a local folder that holds lol/series.csv and the series feeds.");
  return dir.replace(/\/$/, "");
}

export interface SeriesIndexRow {
  id: string;
  event: string;
  stage: string;
  scheduled: string;
  teams: string;
  file: string;
}

export async function readIndex(dir = dataDir()): Promise<SeriesIndexRow[]> {
  const text = await Bun.file(`${dir}/lol/series.csv`).text();
  return text
    .trim()
    .split("\n")
    .slice(1)
    .map((line) => {
      const cells = line.split(",");
      const file = cells.pop()!;
      const [id, event, stage, scheduled, ...rest] = cells;
      return { id, event, stage, scheduled, teams: rest.join(","), file };
    });
}

/** Read one series feed and return its final state: drafts, sides and lineups per game. */
export async function readSeries(row: SeriesIndexRow, dir = dataDir()): Promise<ImportedSeries | null> {
  const raw = Bun.zstdDecompressSync(await Bun.file(`${dir}/${row.file}`).arrayBuffer());
  const lines = new TextDecoder().decode(raw).split("\n");
  let state: { valid?: boolean; startedAt?: string; games?: GridGame[] } | undefined;
  for (const line of lines) {
    if (!line) continue;
    const envelope = JSON.parse(line) as { events: { seriesState?: typeof state }[] };
    for (const ev of envelope.events) if (ev.seriesState?.games?.length) state = ev.seriesState;
  }
  if (!state?.games) return null;

  const games: ImportedGame[] = [];
  for (const g of [...state.games].sort((a, b) => a.sequenceNumber - b.sequenceNumber)) {
    if (!g.finished || g.teams.length !== 2 || !g.draftActions?.length) continue;
    const actions = [...g.draftActions].sort((a, b) => Number(a.sequenceNumber) - Number(b.sequenceNumber));
    const side = (t: GridTeam): ImportedTeamGame => {
      const lineup: Partial<Record<Role, string>> = {};
      t.players.slice(0, 5).forEach((p, i) => {
        if (p.character?.name) lineup[ROLES[i]] = p.character.name;
      });
      const roleOf = new Map(Object.entries(lineup).map(([r, c]) => [c, r as Role]));
      const mine = actions.filter((a) => String(a.drafter.id) === String(t.id));
      const picks = mine.filter((a) => a.type === "pick").map((a) => a.draftable.name);
      return {
        teamId: String(t.id),
        team: t.name,
        side: t.side,
        won: Boolean(t.won),
        picks,
        bans: mine.filter((a) => a.type === "ban").map((a) => a.draftable.name),
        lineup,
        pickOrder: picks.map((c) => roleOf.get(c)).filter((r): r is Role => Boolean(r)),
        players: t.players.slice(0, 5).map((p) => ({ id: String(p.id), champion: p.character?.name ?? "" })),
      };
    };
    const [a, b] = g.teams.map(side);
    const blue = a.side === "blue" ? a : b;
    const red = a.side === "blue" ? b : a;
    games.push({ number: g.sequenceNumber, blue, red });
  }
  return {
    id: row.id,
    event: row.event,
    startedAt: state.startedAt ?? row.scheduled,
    teams: row.teams.split(" vs "),
    valid: state.valid !== false,
    games,
  };
}
