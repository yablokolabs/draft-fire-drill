import { expect, test } from "bun:test";
import { buildReport } from "../src/report";
import type { DraftPlan, Evidence, RoleTable, SeriesState } from "../src/model";

const dir = `${import.meta.dir}/../fixtures/`;
const state: SeriesState = await Bun.file(dir + "game3.json").json();
const plans: DraftPlan[] = await Bun.file(dir + "plans.json").json();
const roles: RoleTable = await Bun.file(dir + "roles.json").json();
const evidence: Evidence = await Bun.file(dir + "evidence.json").json();

const report = buildReport({ state, plans, roles, evidence });
const [a, b] = report.plans;

test("the report lists locked champions and one entry per plan", () => {
  expect(report.locked.length).toBe(20);
  expect(report.plans.map((p) => p.name)).toEqual(plans.map((p) => p.name));
});

test("each threat carries pick and ban counts, sample size and dates from the evidence", () => {
  const t = a.threats.find((t) => t.moves.map((m) => m.champion).sort().join("+") === "Rumble+Taliyah");
  expect(t).toBeDefined();
  expect(t!.supported).toBe(true);
  const taliyah = t!.evidence.find((e) => e.champion === "Taliyah")!;
  expect(taliyah).toMatchObject({ picks: 3, bans: 7, games: 14, first: "2026-01-10", last: "2026-03-02" });
});

test("a threat with a champion the opponent never touched is labelled an unsupported worst case", () => {
  const all = report.plans.flatMap((p) => p.threats);
  const unsupported = all.filter((t) => t.evidence.some((e) => e.picks + e.bans === 0));
  expect(unsupported.length).toBeGreaterThan(0);
  for (const t of unsupported) {
    expect(t.supported).toBe(false);
    expect(t.label).toBe("unsupported worst case");
  }
  for (const t of all.filter((t) => t.supported)) expect(t.label).toBe("seen in opponent drafts");
});

test("a pool break names the roles that share too few champions", () => {
  const t = a.threats[0];
  expect(t.hidden).toBe(true);
  expect(t.why).toContain("top");
  expect(t.why).toContain("mid");
  expect(t.why).toContain("Jayce");
});

test("a sheet break names the lineup that was still possible", () => {
  const t = b.threats.find((t) => t.kind === "sheet");
  expect(t).toBeDefined();
  expect(t!.why).toMatch(/still possible/);
});

test("the best fix is re-checked and reports what is left", () => {
  expect(a.fixes.length).toBeGreaterThan(0);
  expect(a.fixes[0].hiddenLeft).toBe(0);
  expect(typeof a.fixes[0].text).toBe("string");
});
