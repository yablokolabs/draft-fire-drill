/**
 * Drill draft plans against a series state and print the report.
 *
 *   bun src/cli.ts [dir] [--json] [--top N]
 *
 * `dir` holds game3.json (series state), plans.json, roles.json and evidence.json.
 * It defaults to the illustrative fixtures.
 */
import { buildReport, type PlanReport, type ThreatRow } from "./report";

const args = process.argv.slice(2);
const flag = (name: string) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};
const positional = args.filter((a, i) => !a.startsWith("--") && !(i > 0 && args[i - 1] === "--top"));
const dir = (positional[0] ?? `${import.meta.dir}/../fixtures`).replace(/\/$/, "");
const top = Number(flag("--top") ?? 3);

const load = (f: string) => Bun.file(`${dir}/${f}`).json();
const report = buildReport({
  state: await load("game3.json"),
  plans: await load("plans.json"),
  roles: await load("roles.json"),
  evidence: await load("evidence.json"),
});

if (args.includes("--json")) {
  console.log(JSON.stringify(report, null, 2));
  process.exit(0);
}

const moves = (t: ThreatRow) => t.moves.map((m) => `${m.action} ${m.champion} (turn ${m.turn + 1})`).join(" + ");
const evidenceLine = (t: ThreatRow) =>
  t.evidence
    .map((e) => {
      const touched = e.picks + e.bans;
      if (!touched) return `${e.champion}: never picked or banned in ${e.games} games`;
      return `${e.champion}: picked ${e.picks}, banned ${e.bans} in ${e.games} games (${e.first} to ${e.last})`;
    })
    .join("; ");

function printPlan(p: PlanReport) {
  console.log(`\n== ${p.name}`);
  if (!p.baselineOk) {
    console.log("   No legal lineup even if the opponent touches nothing. Fix the plan first.");
    return;
  }
  const hidden = p.threats.filter((t) => t.hidden);
  const obvious = p.threats.length - hidden.length;
  console.log(`   ${p.threats.length} breaking sequences of at most 2 moves: ${hidden.length} hidden, ${obvious} obvious.`);
  for (const [i, t] of hidden.slice(0, top).entries()) {
    console.log(`\n   ${i + 1}. ${moves(t)}  [${t.kind} break, ${t.label}]`);
    console.log(`      Why: ${t.why}`);
    console.log(`      Evidence: ${evidenceLine(t)}`);
  }
  if (hidden.length > top) console.log(`\n   ... ${hidden.length - top} more hidden (use --top).`);
  const [fix] = p.fixes;
  if (fix) console.log(`\n   Fix: ${fix.text} Leaves ${fix.hiddenLeft} hidden and ${fix.threatsLeft} total breaks.`);
  else if (p.threats.length) console.log("\n   No single change reduces the breaks.");
}

console.log(`${report.label}`);
console.log(`Game ${report.game}: ${report.us} (${report.side}) vs ${report.opponent}`);
console.log(`Opponent evidence: ${report.sampleGames} games`);
console.log(`Locked by Fearless (${report.locked.length}): ${report.locked.join(", ")}`);
for (const p of report.plans) printPlan(p);
