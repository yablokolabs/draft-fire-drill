import { DRAFT_ORDER, lockedOutFor, type Action } from "./draft";
import { bottleneck, findLineup, type Lineup } from "./lineup";
import { ROLES, type DraftPlan, type Evidence, type Role, type SeriesState } from "./model";

/** One opponent move that takes a champion from our plan (a ban or a pick). */
export interface Hit {
  turn: number;
  action: Action;
  champion: string;
}

export type BreakKind =
  /** No five-role lineup exists any more: the pool itself is gone. */
  | "pool"
  /** A lineup still exists, but the sheet's pick order and fallbacks walk past it. */
  | "sheet";

export interface Outcome {
  ok: boolean;
  lineup: Lineup;
  failedRole?: Role;
  failedTurn?: number;
  kind?: BreakKind;
  /** Roles that compete for too few champions, when kind is "pool". */
  bottleneck?: { roles: Role[]; champions: string[] };
  /** A lineup that was still possible when the sheet failed, when kind is "sheet". */
  rescue?: Lineup;
}

/** Play the plan through one draft in which the opponent makes the given hits. */
export function simulate(plan: DraftPlan, state: SeriesState, hits: Hit[]): Outcome {
  const locked = lockedOutFor(state);
  const taken = new Set<string>();
  const lineup: Lineup = {};
  const ourSide = state.us.side;
  let pickSlot = 0;
  let banSlot = 0;
  const hitAt = new Map(hits.map((h) => [h.turn, h]));

  for (const turn of DRAFT_ORDER) {
    if (turn.side !== ourSide) {
      const h = hitAt.get(turn.index);
      if (h) taken.add(h.champion);
      continue;
    }
    if (turn.action === "ban") {
      const c = plan.bans?.[banSlot++];
      if (c) taken.add(c);
      continue;
    }
    const role = plan.pickOrder[pickSlot++];
    const usable = (c: string) => !taken.has(c) && !locked.has(c);
    const choice = plan.options[role].find(usable);
    if (!choice) {
      // Check the whole plan against what the opponent took, ignoring our own pick order:
      // if no lineup exists even then, the pool is broken; otherwise the sheet is.
      const opponentTook = new Set([...hits.map((h) => h.champion), ...(plan.bans ?? [])]);
      const pool: Partial<Record<Role, string[]>> = {};
      for (const r of ROLES) pool[r] = plan.options[r].filter((c) => !locked.has(c) && !opponentTook.has(c));
      const rescue = findLineup(pool);
      return {
        ok: false,
        lineup,
        failedRole: role,
        failedTurn: turn.index,
        kind: rescue ? "sheet" : "pool",
        bottleneck: rescue ? undefined : (bottleneck(pool) ?? undefined),
        rescue: rescue ?? undefined,
      };
    }
    lineup[role] = choice;
    taken.add(choice);
  }
  return { ok: true, lineup };
}

export interface Threat {
  hits: Hit[];
  outcome: Outcome;
  /**
   * True when the break is not visible role by role: two or more roles fall back on the
   * same champions, or the sheet's order walks past a lineup that still exists. A role
   * whose every option was simply taken is visible on any draft sheet, so it is not hidden.
   */
  hidden: boolean;
  /** How many other timings of the same champions also break the plan. */
  timings: number;
  support: ThreatSupport;
}

export interface ThreatSupport {
  /** Every champion in the threat has been picked or banned by the opponent at least once. */
  observed: boolean;
  perChampion: { champion: string; picks: number; bans: number; games: number; first?: string; last?: string }[];
}

export function supportFor(champions: string[], evidence: Evidence): ThreatSupport {
  const perChampion = champions.map((c) => {
    const e = evidence[c];
    return { champion: c, picks: e?.picks ?? 0, bans: e?.bans ?? 0, games: e?.games ?? 0, first: e?.first, last: e?.last };
  });
  return { observed: perChampion.every((p) => p.picks + p.bans > 0), perChampion };
}

/** Champions in the plan that are still available in this game. */
export function planPool(plan: DraftPlan, state: SeriesState): string[] {
  const locked = lockedOutFor(state);
  return [...new Set(ROLES.flatMap((r) => plan.options[r]))].filter((c) => !locked.has(c)).sort();
}

export interface DrillResult {
  plan: string;
  /** The plan works when the opponent touches none of its champions. */
  baseline: Outcome;
  threats: Threat[];
}

/**
 * Try every opponent sequence of at most `maxHits` moves against the plan's champions and
 * keep the ones that break it. A threat that contains a smaller breaking threat is dropped.
 */
export function drill(plan: DraftPlan, state: SeriesState, evidence: Evidence = {}, maxHits = 2): DrillResult {
  const baseline = simulate(plan, state, []);
  const pool = planPool(plan, state);
  const oppTurns = DRAFT_ORDER.filter((t) => t.side !== state.us.side);
  const found = new Map<string, Threat>();
  const brokenSets: Set<string>[] = [];

  const consider = (hits: Hit[]) => {
    const champs = hits.map((h) => h.champion);
    if (new Set(champs).size !== champs.length) return;
    if (brokenSets.some((s) => s.size < champs.length && [...s].every((c) => champs.includes(c)))) return;
    const outcome = simulate(plan, state, hits);
    if (outcome.ok) return;
    // A hit placed after we already locked that champion did nothing: not a real threat shape.
    if (hits.some((h) => Object.values(outcome.lineup).includes(h.champion))) return;
    if (hits.some((h) => outcome.failedTurn !== undefined && h.turn > outcome.failedTurn)) return;
    const key = [...champs].sort().join("+");
    const prev = found.get(key);
    if (prev) {
      prev.timings++;
      return;
    }
    const hidden = outcome.kind === "sheet" || (outcome.bottleneck?.roles.length ?? 0) >= 2;
    found.set(key, { hits, outcome, hidden, timings: 1, support: { observed: false, perChampion: [] } });
  };

  if (!baseline.ok) return { plan: plan.name, baseline, threats: [] };

  for (let size = 1; size <= maxHits; size++) {
    const before = new Set(found.keys());
    const rec = (start: number, hits: Hit[]) => {
      if (hits.length === size) return consider(hits);
      for (let i = start; i < oppTurns.length; i++) {
        const t = oppTurns[i];
        for (const c of pool) rec(i + 1, [...hits, { turn: t.index, action: t.action, champion: c }]);
      }
    };
    rec(0, []);
    for (const k of found.keys()) if (!before.has(k)) brokenSets.push(new Set(k.split("+")));
  }

  const threats = [...found.values()];
  for (const t of threats) t.support = supportFor(t.hits.map((h) => h.champion), evidence);
  threats.sort(
    (a, b) =>
      Number(b.hidden) - Number(a.hidden) ||
      a.hits.length - b.hits.length ||
      Number(b.support.observed) - Number(a.support.observed) ||
      weight(b) - weight(a),
  );
  return { plan: plan.name, baseline, threats };
}

function weight(t: Threat): number {
  return Math.min(...t.support.perChampion.map((p) => (p.games ? (p.picks + p.bans) / p.games : 0)));
}
