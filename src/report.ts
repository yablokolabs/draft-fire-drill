import { lockedOutFor } from "./draft";
import { drill, type Threat } from "./drill";
import { describe, findFixes } from "./fix";
import { ROLES, type DraftPlan, type Evidence, type RoleTable, type SeriesState } from "./model";

export interface ReportInput {
  state: SeriesState;
  plans: DraftPlan[];
  roles: RoleTable;
  evidence: Evidence;
  maxHits?: number;
}

export interface MoveRow {
  turn: number;
  action: "ban" | "pick";
  champion: string;
}

export interface EvidenceRow {
  champion: string;
  picks: number;
  bans: number;
  games: number;
  first?: string;
  last?: string;
}

export interface ThreatRow {
  moves: MoveRow[];
  kind: "pool" | "sheet";
  hidden: boolean;
  why: string;
  supported: boolean;
  label: "seen in opponent drafts" | "unsupported worst case";
  evidence: EvidenceRow[];
  /** Other turn timings of the same champions that also break the plan. */
  otherTimings: number;
}

export interface FixRow {
  text: string;
  /** The plan with the change applied. */
  plan: DraftPlan;
  cost: number;
  threatsLeft: number;
  hiddenLeft: number;
}

export interface PlanReport {
  name: string;
  /** False when the plan has no legal lineup even before the opponent acts. */
  baselineOk: boolean;
  baselineLineup: Record<string, string>;
  threats: ThreatRow[];
  hiddenCount: number;
  fixes: FixRow[];
}

export interface Report {
  label: string;
  game: number;
  us: string;
  side: string;
  opponent: string;
  locked: string[];
  /** Number of opponent games the evidence covers. */
  sampleGames: number;
  plans: PlanReport[];
}

function why(t: Threat): string {
  const o = t.outcome;
  if (o.kind === "sheet") {
    const rescue = ROLES.map((r) => `${o.rescue?.[r]} ${r}`).join(", ");
    return `The sheet reaches ${o.failedRole} with no option left, but ${rescue} was still possible.`;
  }
  const b = o.bottleneck;
  if (!b || b.roles.length === 0) return `No five-role lineup is left.`;
  if (b.champions.length === 0) return `${b.roles.join(" and ")} has no champion left.`;
  const roles = `${b.roles.slice(0, -1).join(", ")} and ${b.roles.at(-1)}`;
  const n = b.champions.length;
  return `${roles} ${b.roles.length === 2 ? "both" : "all"} fall back on ${b.champions.join(", ")}: ${b.roles.length} roles, ${n} champion${n === 1 ? "" : "s"}.`;
}

function threatRow(t: Threat, sample: number): ThreatRow {
  return {
    moves: t.hits.map((h) => ({ turn: h.turn, action: h.action, champion: h.champion })),
    kind: t.outcome.kind!,
    hidden: t.hidden,
    why: why(t),
    supported: t.support.observed,
    label: t.support.observed ? "seen in opponent drafts" : "unsupported worst case",
    evidence: t.support.perChampion.map((p) => ({ ...p, games: p.games || sample })),
    otherTimings: t.timings - 1,
  };
}

/** Drill every plan against the series state and collect a report that a CLI or a page can show. */
export function buildReport({ state, plans, roles, evidence, maxHits = 2 }: ReportInput): Report {
  const sampleGames = Math.max(0, ...Object.values(evidence).map((e) => e.games));
  return {
    label: state.label,
    game: state.game,
    us: state.us.team,
    side: state.us.side,
    opponent: state.opponent.team,
    locked: [...lockedOutFor(state)].sort(),
    sampleGames,
    plans: plans.map((plan) => {
      const r = drill(plan, state, evidence, maxHits);
      const fixes = r.threats.length ? findFixes(plan, state, roles, evidence, maxHits) : [];
      return {
        name: plan.name,
        baselineOk: r.baseline.ok,
        baselineLineup: { ...r.baseline.lineup },
        threats: r.threats.map((t) => threatRow(t, sampleGames)),
        hiddenCount: r.threats.filter((t) => t.hidden).length,
        fixes: fixes.map((f) => ({
          text: describe(f.change),
          plan: f.plan,
          cost: f.cost,
          threatsLeft: f.remaining,
          hiddenLeft: f.remainingHidden,
        })),
      };
    }),
  };
}
