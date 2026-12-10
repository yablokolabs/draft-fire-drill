/**
 * Scan local GRID series for real Game 3 states where a team's history-based draft sheet has
 * a hidden two-move break that the opponent's own pick/ban record supports.
 *
 *   GRID_DATA_DIR=/path/to/data bun src/scan.ts [--team "Team Name"] [--limit 10]
 *
 * Imported series are cached in .cache/ (git-ignored) so later runs are fast.
 */
import { drill } from "./drill";
import { readIndex, readSeries, dataDir, type ImportedSeries } from "./import/grid";
import { game3Cases, normalizeRoles, roleTable } from "./import/corpus";
import { findFixes, describe } from "./fix";

const args = process.argv.slice(2);
const flag = (name: string) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};

export async function loadCorpus(): Promise<ImportedSeries[]> {
  const cache = `${import.meta.dir}/../.cache/series.json`;
  const f = Bun.file(cache);
  if (await f.exists()) return f.json();
  const dir = dataDir();
  const out: ImportedSeries[] = [];
  for (const row of await readIndex(dir)) {
    const s = await readSeries(row, dir);
    if (s) out.push(s);
  }
  await Bun.write(cache, JSON.stringify(out));
  return out;
}

if (import.meta.main) {
  const t0 = performance.now();
  const series = await loadCorpus();
  normalizeRoles(series);
  const roles = roleTable(series);
  let cases = game3Cases(series);
  const team = flag("--team");
  if (team) cases = cases.filter((c) => c.state.us.team === team);
  const limit = Number(flag("--limit") ?? 10);
  console.log(`${series.length} series, ${cases.length} Game 3 cases (${((performance.now() - t0) / 1000).toFixed(1)} s)`);

  const hits = [];
  for (const c of cases) {
    const r = drill(c.plan, c.state, c.evidence);
    if (!r.baseline.ok) continue;
    const hidden = r.threats.filter((t) => t.hidden && t.support.observed);
    if (hidden.length) hits.push({ c, r, hidden });
  }
  console.log(`${hits.length} cases with an evidence-backed hidden break`);
  hits.sort((a, b) => b.hidden.length - a.hidden.length);
  for (const { c, hidden } of hits.slice(0, limit)) {
    const t = hidden[0];
    const tookIt = t.hits.filter((h) => [...c.actual.opponentBans, ...c.actual.opponentPicks].includes(h.champion));
    console.log(`\n${c.state.label} — us: ${c.state.us.team} (${c.state.us.side})`);
    console.log(`  plan: ${Object.entries(c.plan.options).map(([r, o]) => `${r}=${o.join("/")}`).join("  ")}`);
    console.log(`  order: ${c.plan.pickOrder.join(" > ")}`);
    console.log(
      `  break: ${t.hits.map((h) => `${h.action} ${h.champion}`).join(" + ")} -> ${t.outcome.kind}` +
        (t.outcome.bottleneck ? ` (${t.outcome.bottleneck.roles.join("+")} share ${t.outcome.bottleneck.champions.join(", ") || "nothing"})` : "") +
        `  [${hidden.length} hidden]`,
    );
    console.log(`  support: ${t.support.perChampion.map((p) => `${p.champion} ${p.picks}P/${p.bans}B in ${p.games}`).join(", ")}`);
    console.log(`  opponent actually took: ${tookIt.map((h) => h.champion).join(", ") || "none of these"}`);
    const [fix] = findFixes(c.plan, c.state, roles, c.evidence);
    if (fix) console.log(`  fix: ${describe(fix.change)} -> ${fix.remainingHidden} hidden left`);
  }
}
