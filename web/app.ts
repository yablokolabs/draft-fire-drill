import evidence from "../fixtures/evidence.json";
import examplePlans from "../fixtures/plans.json";
import roles from "../fixtures/roles.json";
import state from "../fixtures/game3.json";
import { ROLES, type DraftPlan, type Evidence, type Role, type RoleTable, type SeriesState } from "../src/model";
import { buildReport, type PlanReport, type Report, type ThreatRow } from "../src/report";

const series = state as SeriesState;
const roleTable = roles as RoleTable;
const opponentEvidence = evidence as Evidence;
const clone = (p: unknown) => JSON.parse(JSON.stringify(p));
let plans: DraftPlan[] = clone(examplePlans);

const $ = (id: string) => document.getElementById(id)!;
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const list = (s: string) => s.split(",").map((x) => x.trim()).filter(Boolean);

function renderSeries(report?: Report) {
  const locked = report?.locked ?? [];
  $("series").innerHTML = `
    <div class="meta">
      <span class="game">Game ${series.game}</span>
      <span><b>${esc(series.us.team)}</b> (${series.us.side}) vs <b>${esc(series.opponent.team)}</b></span>
      <span class="muted">${esc(series.label)}</span>
    </div>
    <div class="locked">
      <span class="muted">Locked by Fearless (${locked.length}):</span>
      ${locked.map((c) => `<span class="chip gone">${esc(c)}</span>`).join("")}
    </div>`;
}

function sheet(plan: DraftPlan, i: number): string {
  const rows = ROLES.map(
    (r) => `<label class="row"><span class="role">${r}</span>
      <input data-plan="${i}" data-role="${r}" value="${esc(plan.options[r].join(", "))}" aria-label="${r} options" /></label>`,
  ).join("");
  return `
    <input class="name" data-plan="${i}" data-field="name" value="${esc(plan.name)}" aria-label="Plan name" />
    <div class="sheet">${rows}</div>
    <label class="row"><span class="role">order</span>
      <input data-plan="${i}" data-field="order" value="${esc(plan.pickOrder.join(", "))}" aria-label="Pick order" /></label>
    <label class="row"><span class="role">bans</span>
      <input data-plan="${i}" data-field="bans" value="${esc((plan.bans ?? []).join(", "))}" aria-label="Our bans" /></label>`;
}

function evidenceCell(t: ThreatRow): string {
  return t.evidence
    .map((e) => {
      const touched = e.picks + e.bans;
      const pct = e.games ? Math.round((100 * touched) / e.games) : 0;
      const detail = touched
        ? `picked ${e.picks}, banned ${e.bans} of ${e.games} games, ${e.first} to ${e.last}`
        : `never picked or banned in ${e.games} games`;
      return `<div class="ev"><span class="champ">${esc(e.champion)}</span>
        <span class="bar"><span style="width:${pct}%"></span></span>
        <span class="muted">${detail}</span></div>`;
    })
    .join("");
}

function threat(t: ThreatRow, n: number): string {
  const moves = t.moves.map((m) => `<span class="move ${m.action}">${m.action} ${esc(m.champion)}</span>`).join('<span class="plus">+</span>');
  return `<li class="threat ${t.hidden ? "hidden" : "obvious"}">
    <div class="head"><span class="n">${n}</span>${moves}
      <span class="badge ${t.kind}">${t.kind} break</span>
      <span class="badge ${t.supported ? "seen" : "unsupported"}">${t.label}</span></div>
    <p class="why">${esc(t.why)}</p>
    ${evidenceCell(t)}
  </li>`;
}

function result(p: PlanReport, i: number): string {
  if (!p.baselineOk) return `<div class="verdict bad">No legal lineup even before the opponent acts. Check the options and the pick order.</div>`;
  const hidden = p.threats.filter((t) => t.hidden);
  const obvious = p.threats.filter((t) => !t.hidden);
  const verdict = hidden.length
    ? `<div class="verdict bad">${hidden.length} hidden break${hidden.length > 1 ? "s" : ""}</div>`
    : `<div class="verdict ok">No hidden breaks in two moves</div>`;
  const fix = p.fixes[0];
  const fixHtml = fix
    ? `<div class="fix"><div><b>Smallest fix:</b> ${esc(fix.text)}
        <span class="muted">Re-drilled: ${fix.hiddenLeft} hidden, ${fix.threatsLeft} total breaks left.</span></div>
        <button class="apply" data-apply="${i}">Apply fix and re-drill</button></div>`
    : "";
  return `${verdict}
    <ol class="threats">${hidden.map((t, k) => threat(t, k + 1)).join("")}</ol>
    ${fixHtml}
    ${obvious.length ? `<details><summary>${obvious.length} obvious break${obvious.length > 1 ? "s" : ""} (a role runs out of options)</summary>
      <ol class="threats">${obvious.map((t, k) => threat(t, k + 1)).join("")}</ol></details>` : ""}`;
}

let last: Report | undefined;

function render() {
  renderSeries(last);
  $("plans").innerHTML = plans
    .map((p, i) => `<article class="plan"><div class="card">${sheet(p, i)}</div>
      <div class="out">${last ? result(last.plans[i], i) : ""}</div></article>`)
    .join("");
}

function readInputs() {
  document.querySelectorAll<HTMLInputElement>("input[data-plan]").forEach((el) => {
    const p = plans[Number(el.dataset.plan)];
    if (el.dataset.role) p.options[el.dataset.role as Role] = list(el.value);
    else if (el.dataset.field === "name") p.name = el.value;
    else if (el.dataset.field === "order") p.pickOrder = list(el.value) as Role[];
    else if (el.dataset.field === "bans") p.bans = list(el.value);
  });
}

function validate(): string | null {
  for (const p of plans) {
    const order = [...p.pickOrder].sort().join();
    if (order !== [...ROLES].sort().join()) return `${p.name}: the order must list each role once (${ROLES.join(", ")}).`;
    const unknown = ROLES.flatMap((r) => p.options[r]).filter((c) => !roleTable[c]);
    if (unknown.length) return `${p.name}: unknown champion ${unknown[0]}.`;
  }
  return null;
}

function run() {
  readInputs();
  const err = validate();
  if (err) {
    $("status").textContent = err;
    return;
  }
  $("status").textContent = "Drilling…";
  setTimeout(() => {
    const t0 = performance.now();
    last = buildReport({ state: series, plans, roles: roleTable, evidence: opponentEvidence });
    const ms = Math.round(performance.now() - t0);
    render();
    $("status").textContent = `Drilled ${plans.length} plans against every opponent sequence of up to 2 moves in ${ms} ms.`;
  }, 20);
}

$("run").addEventListener("click", run);
$("reset").addEventListener("click", () => {
  plans = clone(examplePlans);
  last = undefined;
  render();
  run();
});
$("plans").addEventListener("click", (e) => {
  const b = (e.target as HTMLElement).closest<HTMLButtonElement>("button[data-apply]");
  if (!b || !last) return;
  const i = Number(b.dataset.apply);
  plans[i] = clone(last.plans[i].fixes[0].plan);
  if (!plans[i].name.endsWith(" (fixed)")) plans[i].name += " (fixed)";
  render();
  run();
});

render();
run();
