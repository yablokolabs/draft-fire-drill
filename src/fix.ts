import { lockedOutFor } from "./draft";
import { drill, type DrillResult } from "./drill";
import { ROLES, type DraftPlan, type Evidence, type Role, type RoleTable, type SeriesState } from "./model";

export type Change =
  | { kind: "pick-earlier"; role: Role; swapWith: Role }
  | { kind: "prefer"; role: Role; champion: string }
  | { kind: "add-fallback"; role: Role; champion: string };

export interface Fix {
  change: Change;
  plan: DraftPlan;
  result: DrillResult;
  /** Threats left after the change; 0 means the plan survives every tested sequence. */
  remaining: number;
  /** Hidden threats left after the change. */
  remainingHidden: number;
  cost: number;
}

export function describe(c: Change): string {
  switch (c.kind) {
    case "pick-earlier":
      return `Lock ${c.role} before ${c.swapWith} (swap their pick slots).`;
    case "prefer":
      return `Make ${c.champion} the first ${c.role} option.`;
    case "add-fallback":
      return `Add ${c.champion} as a ${c.role} fallback.`;
  }
}

function clone(p: DraftPlan): DraftPlan {
  return {
    ...p,
    options: Object.fromEntries(ROLES.map((r) => [r, [...p.options[r]]])) as Record<Role, string[]>,
    pickOrder: [...p.pickOrder],
    bans: p.bans ? [...p.bans] : undefined,
  };
}

function* candidates(plan: DraftPlan, state: SeriesState, roles: RoleTable): Generator<[Change, DraftPlan]> {
  for (let i = 0; i < plan.pickOrder.length; i++)
    for (let j = i + 1; j < plan.pickOrder.length; j++) {
      const p = clone(plan);
      [p.pickOrder[i], p.pickOrder[j]] = [p.pickOrder[j], p.pickOrder[i]];
      yield [{ kind: "pick-earlier", role: plan.pickOrder[j], swapWith: plan.pickOrder[i] }, p];
    }
  for (const r of ROLES)
    for (let i = 1; i < plan.options[r].length; i++) {
      const p = clone(plan);
      const [c] = p.options[r].splice(i, 1);
      p.options[r].unshift(c);
      yield [{ kind: "prefer", role: r, champion: c }, p];
    }
  const locked = lockedOutFor(state);
  const inPlan = new Set(ROLES.flatMap((r) => plan.options[r]));
  const banned = new Set(plan.bans ?? []);
  for (const [champ, rs] of Object.entries(roles)) {
    if (locked.has(champ) || inPlan.has(champ) || banned.has(champ)) continue;
    for (const r of rs) {
      const p = clone(plan);
      p.options[r].push(champ);
      yield [{ kind: "add-fallback", role: r, champion: champ }, p];
    }
  }
}

const COST: Record<Change["kind"], number> = { "pick-earlier": 1, prefer: 1, "add-fallback": 2 };

/**
 * Search single changes to the plan and return the ones that leave the fewest threats.
 * Reordering is cheaper than adding a champion, because it does not change the pool.
 * An added fallback is a weaker fix if the opponent can take it too, so ties prefer
 * reorders and then champions the opponent has rarely touched.
 */
export function findFixes(
  plan: DraftPlan,
  state: SeriesState,
  roles: RoleTable,
  evidence: Evidence = {},
  maxHits = 2,
  limit = 3,
): Fix[] {
  const hiddenCount = (r: DrillResult) => r.threats.filter((t) => t.hidden).length;
  const before = drill(plan, state, evidence, maxHits);
  if (before.threats.length === 0) return [];
  const fixes: Fix[] = [];
  for (const [change, p] of candidates(plan, state, roles)) {
    const result = drill(p, state, evidence, maxHits);
    if (!result.baseline.ok) continue;
    const better =
      hiddenCount(result) < hiddenCount(before) ||
      (hiddenCount(result) === hiddenCount(before) && result.threats.length < before.threats.length);
    if (!better) continue;
    fixes.push({ change, plan: p, result, remaining: result.threats.length, remainingHidden: hiddenCount(result), cost: COST[change.kind] });
  }
  const touched = (f: Fix) =>
    f.change.kind === "add-fallback" ? (evidence[f.change.champion]?.picks ?? 0) + (evidence[f.change.champion]?.bans ?? 0) : 0;
  fixes.sort(
    (a, b) =>
      a.remainingHidden - b.remainingHidden || a.remaining - b.remaining || a.cost - b.cost || touched(a) - touched(b),
  );
  return fixes.slice(0, limit);
}
