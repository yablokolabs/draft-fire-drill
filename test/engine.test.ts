import { describe as group, expect, test } from "bun:test";
import { lockedOut } from "../src/draft";
import { drill, simulate } from "../src/drill";
import { findFixes } from "../src/fix";
import { bottleneck, findLineup } from "../src/lineup";
import type { DraftPlan, Evidence, RoleTable, SeriesState } from "../src/model";

const dir = `${import.meta.dir}/../fixtures/`;
const state: SeriesState = await Bun.file(dir + "game3.json").json();
const plans: DraftPlan[] = await Bun.file(dir + "plans.json").json();
const roles: RoleTable = await Bun.file(dir + "roles.json").json();
const evidence: Evidence = await Bun.file(dir + "evidence.json").json();
const [planA, planB] = plans;

group("lineup", () => {
  test("finds a lineup when one exists", () => {
    const l = findLineup({ top: ["A", "B"], jungle: ["B"], mid: ["C"], bot: ["D"], support: ["E"] });
    expect(l).toEqual({ top: "A", jungle: "B", mid: "C", bot: "D", support: "E" });
  });

  test("no lineup when every champion is available but two roles share one", () => {
    const pool = { top: ["Jayce"], jungle: ["Vi"], mid: ["Jayce"], bot: ["Jhin"], support: ["Braum"] };
    expect(findLineup(pool)).toBeNull();
    expect(bottleneck(pool)).toEqual({ roles: ["top", "mid"], champions: ["Jayce"] });
  });

  test("matching reassigns an earlier choice to make room", () => {
    const l = findLineup({ top: ["X", "Y"], jungle: ["X"], mid: ["M"], bot: ["B"], support: ["S"] });
    expect(l?.jungle).toBe("X");
    expect(l?.top).toBe("Y");
  });
});

group("fearless", () => {
  test("champions picked in earlier games are locked out for both teams; bans are not", () => {
    const out = lockedOut(state.previousGames, true);
    expect(out.has("K'Sante")).toBe(true);
    expect(out.has("Gnar")).toBe(true);
    expect(out.has("Taliyah")).toBe(false);
    expect(out.size).toBe(20);
  });

  test("standard draft locks nothing", () => {
    expect(lockedOut(state.previousGames, false).size).toBe(0);
  });

  test("a plan option that was picked earlier in the series is skipped", () => {
    const p: DraftPlan = { ...planB, options: { ...planB.options, top: ["K'Sante", "Sion"] } };
    expect(simulate(p, state, []).lineup.top).toBe("Sion");
  });
});

group("drill", () => {
  test("Plan A breaks on two bans that leave top and mid sharing Jayce", () => {
    const r = drill(planA, state, evidence);
    expect(r.baseline.ok).toBe(true);
    const flex = r.threats.find((t) => t.hits.map((h) => h.champion).sort().join() === "Rumble,Taliyah");
    expect(flex).toBeDefined();
    expect(flex!.hidden).toBe(true);
    expect(flex!.outcome.kind).toBe("pool");
    expect(flex!.outcome.bottleneck).toEqual({ roles: ["top", "mid"], champions: ["Jayce"] });
    expect(flex!.support.observed).toBe(true);
    expect(r.threats[0]).toBe(flex!);
  });

  test("every reported threat really breaks the plan, and no one-move threat is missed", () => {
    for (const p of plans) {
      const r = drill(p, state, evidence);
      for (const t of r.threats) expect(simulate(p, state, t.hits).ok).toBe(false);
      expect(r.threats.filter((t) => t.hits.length === 1)).toHaveLength(0);
    }
  });

  test("a plan with three deep, disjoint options per role has no two-move break", () => {
    const deep: DraftPlan = {
      name: "deep",
      options: {
        top: ["Sion", "Ornn", "Rumble"],
        jungle: ["Viego", "Maokai", "Vi"],
        mid: ["Aurora", "Galio", "Taliyah"],
        bot: ["Jhin", "Kalista", "Ashe"],
        support: ["Braum", "Leona", "Renata Glasc"],
      },
      pickOrder: ["bot", "jungle", "support", "top", "mid"],
    };
    const r = drill(deep, state, evidence);
    expect(r.baseline.ok).toBe(true);
    expect(r.threats).toHaveLength(0);
  });

  test("Plan B has a sheet break: a lineup still exists but the order walks past it", () => {
    const r = drill(planB, state, evidence);
    const sheet = r.threats.find((t) => t.outcome.kind === "sheet");
    expect(sheet).toBeDefined();
    expect(sheet!.hidden).toBe(true);
    expect(findLineup(Object.fromEntries(Object.entries(sheet!.outcome.rescue!).map(([k, v]) => [k, [v]])))).not.toBeNull();
  });
});

group("fixes", () => {
  test("the best fix for Plan A removes every hidden threat, checked by re-running the drill", () => {
    const [best] = findFixes(planA, state, roles, evidence);
    expect(best).toBeDefined();
    expect(best.remainingHidden).toBe(0);
    expect(drill(best.plan, state, evidence).threats.filter((t) => t.hidden)).toHaveLength(0);
    expect(best.plan.options.top.length + best.plan.options.mid.length).toBeGreaterThan(4);
  });

  test("the best fix for Plan B is a reorder, so it needs no new champion", () => {
    const [best] = findFixes(planB, state, roles, evidence);
    expect(best.remainingHidden).toBe(0);
    expect(best.change.kind).not.toBe("add-fallback");
  });

  test("a fix never uses a champion locked out by Fearless", () => {
    const locked = lockedOut(state.previousGames, true);
    for (const f of findFixes(planA, state, roles, evidence, 2, 50))
      if (f.change.kind === "add-fallback") expect(locked.has(f.change.champion)).toBe(false);
  });
});
