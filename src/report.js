// HTML plan for the dispatcher, with a small route map per truck, plus plain-text driver messages.
import { coords, CITIES } from "./geo.js";
import { central } from "./match.js";

const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const usd = (n) => "$" + Math.round(n).toLocaleString("en-US");

const W = 520, H = 300, PAD = 46;

// Fits the map to the cities on this truck's route, keeping the aspect ratio
// (longitude shrunk by cos(latitude) so distances look right).
function projector(cities) {
  const pts = cities.map(coords);
  const midLat = pts.reduce((s, p) => s + p[0], 0) / pts.length;
  const k = Math.cos((midLat * Math.PI) / 180);
  const xs = pts.map((p) => p[1] * k), ys = pts.map((p) => p[0]);
  let [minX, maxX, minY, maxY] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const span = Math.max((maxX - minX) / (W - 2 * PAD), (maxY - minY) / (H - 2 * PAD), 0.004);
  const cx = (minX + maxX) / 2, cy = (minY + maxY) / 2;
  const xy = (city) => {
    const [lat, lon] = coords(city);
    return [W / 2 + (lon * k - cx) / span, H / 2 - (lat - cy) / span];
  };
  return xy;
}

function routeMap(truck, pick) {
  const route = [truck.drop.city, truck.goal.city, ...(pick ? pick.lane.split(" to ") : [])];
  const xy = projector(route);
  const inView = ([x, y]) => x > 8 && x < W - 8 && y > 8 && y < H - 8;
  const context = Object.keys(CITIES).filter((c) => !route.includes(c)).map((c) => [c, xy(c)]).filter(([, p]) => inView(p))
    .map(([c, p]) => `<circle cx="${p[0].toFixed(1)}" cy="${p[1].toFixed(1)}" r="2.5" class="ctx"/><text x="${(p[0] + 5).toFixed(1)}" y="${(p[1] + 3).toFixed(1)}" class="ctxt">${esc(c.split(",")[0])}</text>`).join("");
  const drop = xy(truck.drop.city), goal = xy(truck.goal.city);
  const line = (a, b, cls) => `<line x1="${a[0].toFixed(1)}" y1="${a[1].toFixed(1)}" x2="${b[0].toFixed(1)}" y2="${b[1].toFixed(1)}" class="${cls}"/>`;
  const dot = (p, label, cls) => `<circle cx="${p[0].toFixed(1)}" cy="${p[1].toFixed(1)}" r="5" class="${cls}"/>${p[0] > W - 110 ? `<text x="${(p[0] - 9).toFixed(1)}" y="${(p[1] - 9).toFixed(1)}" text-anchor="end">` : `<text x="${(p[0] + 9).toFixed(1)}" y="${(p[1] + 5).toFixed(1)}">`}${esc(label.split(",")[0])}</text>`;
  let body = line(drop, goal, "direct");
  let dots = dot(drop, truck.drop.city, "drop") + dot(goal, truck.goal.city, "goal");
  if (pick) {
    const [o, d] = pick.lane.split(" to ");
    const po = xy(o), pd = xy(d);
    body += line(drop, po, "empty") + line(po, pd, "loaded") + line(pd, goal, "empty");
    if (o !== truck.drop.city) dots += dot(po, o, "stop");
    if (d !== truck.goal.city) dots += dot(pd, d, "stop");
  }
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Route map"><rect width="${W}" height="${H}" rx="8" class="bg"/>${context}${body}${dots}</svg>`;
}

export function dispatchMessage({ truck, pick }) {
  if (!pick) {
    return `${truck.id} (${truck.driver}): No backhaul today. After you unload ${truck.drop.load} in ${truck.drop.city}, head ${truck.goal.type === "home" ? "home" : "to your next pickup"} in ${truck.goal.city}, due by ${central(truck.goal.by)}.`;
  }
  const [o, d] = pick.lane.split(" to ");
  const where = truck.goal.type === "home" ? "home" : "your next pickup";
  const pickup = pick.miles.to_pickup === 0
    ? `pick up ${pick.load} right there at ${central(pick.pickup_at)}.`
    : `run ${pick.miles.to_pickup} miles empty to ${o} and pick up at ${central(pick.pickup_at)}.`;
  const after = pick.miles.to_goal === 0
    ? `That puts you ${truck.goal.type === "home" ? "home" : "where your next pickup is"}, free after unloading about ${central(pick.goal_arrival)}.`
    : `Then ${pick.miles.to_goal} miles to ${where} in ${truck.goal.city}, arriving about ${central(pick.goal_arrival)}.`;
  return [
    `${truck.id} (${truck.driver}): Backhaul booked, load ${pick.load}.`,
    `After you unload ${truck.drop.load} in ${truck.drop.city}, ${pickup}`,
    `Deliver in ${d} at ${central(pick.deliver_at)}. ${after}`,
    `That leaves ${pick.slack_hours} hours to spare before ${central(truck.goal.by)}. Hours of service breaks are built into these times.`,
  ].join("\n");
}

export function renderReport(result, meta) {
  const covered = result.assigned.length;
  const saved = result.assigned.reduce((s, p) => s + p.miles.empty_saved, 0);
  const revenue = result.assigned.reduce((s, p) => s + p.rate, 0);
  const cards = result.byTruck.map(({ truck, pick, alternatives, rejected }) => {
    const near = rejected.filter((r) => r.near_miss);
    const head = `<div class="head"><b>${esc(truck.id)}</b> ${esc(truck.equipment)} <span class="muted">unloads ${esc(truck.drop.city)} ${esc(central(truck.drop.eta))}, due ${esc(truck.goal.type)} ${esc(truck.goal.city)} by ${esc(central(truck.goal.by))}</span></div>`;
    const main = pick
      ? `<div class="pick"><span class="pill ok">Backhaul found</span> <b>${esc(pick.load)}</b> ${esc(pick.lane)} <span class="muted">(${esc(pick.source)})</span>
         <div class="stats"><div><b>${usd(pick.rate)}</b>rate</div><div><b>${pick.miles.empty} mi</b>empty, vs ${pick.miles.direct_empty} running straight back</div><div><b>${usd(pick.profit_vs_empty_return)}</b>better than going back empty</div><div><b>${pick.slack_hours} h</b>spare before ${esc(truck.goal.type)}</div></div>
         <p class="muted">Pickup ${esc(central(pick.pickup_at))}, delivery ${esc(central(pick.deliver_at))}, arrives ${esc(truck.goal.city)} ${esc(central(pick.goal_arrival))}.</p></div>`
      : `<div class="pick"><span class="pill none">No legal backhaul</span> Run empty to ${esc(truck.goal.city)}.</div>`;
    const alts = alternatives.length ? `<p class="small"><b>Also works:</b> ${alternatives.map((a) => `${esc(a.load)} ${esc(a.lane)} (${usd(a.profit_vs_empty_return)} better than empty)`).join("; ")}</p>` : "";
    const misses = near.length ? `<p class="small"><b>Close but no:</b> ${near.map((r) => `${esc(r.load)}: ${esc(r.reasons[0])}`).join("; ")}</p>` : "";
    return `<section class="card"><div class="grid"><div>${head}${main}${alts}${misses}<p class="small muted">${rejected.length - near.length} other loads ruled out on equipment, distance or direction.</p></div><div>${routeMap(truck, pick)}</div></div></section>`;
  }).join("");

  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>Backhaul plan</title>
<meta name="viewport" content="width=device-width, initial-scale=1">
<style>
body{font:15px/1.5 system-ui,-apple-system,Segoe UI,sans-serif;color:#101828;margin:0;background:#f9fafb}
main{max-width:1120px;margin:0 auto;padding:32px 24px}h1{font-size:24px;margin:0 0 4px}.muted{color:#475467}.small{font-size:13.5px;margin:6px 0}
.tiles{display:grid;grid-template-columns:repeat(4,1fr);gap:12px;margin:20px 0 24px}.tile{background:#fff;border:1px solid #eaecf0;border-radius:10px;padding:14px 16px}.tile b{display:block;font-size:26px}
.card{background:#fff;border:1px solid #eaecf0;border-radius:12px;padding:16px 18px;margin-bottom:14px}.grid{display:grid;grid-template-columns:1fr 360px;gap:18px;align-items:start}
.head{margin-bottom:8px}.pick{margin:6px 0}.pill{display:inline-block;padding:2px 10px;border-radius:999px;font-size:13px;font-weight:600}.ok{color:#067647;background:#ecfdf3}.none{color:#b54708;background:#fffaeb}
.stats{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin:10px 0}.stats div{background:#f9fafb;border-radius:8px;padding:8px 10px;font-size:12.5px;color:#475467}.stats b{display:block;font-size:17px;color:#101828}
svg{width:100%;height:auto}svg .bg{fill:#f2f4f7}svg text{font:600 13px system-ui,sans-serif;fill:#101828}svg .ctx{fill:#d0d5dd}svg .ctxt{font:11px system-ui,sans-serif;fill:#98a2b3}
svg .direct{stroke:#98a2b3;stroke-width:2;stroke-dasharray:5 5}svg .empty{stroke:#f79009;stroke-width:2.5;stroke-dasharray:6 4}svg .loaded{stroke:#155eef;stroke-width:3.5}
svg .drop{fill:#155eef}svg .goal{fill:#067647}svg .stop{fill:#fff;stroke:#155eef;stroke-width:2}
.legend{font-size:13px;color:#475467;margin-bottom:12px}.legend i{display:inline-block;width:22px;height:0;border-top:3px solid;vertical-align:middle;margin:0 6px 0 14px}
@media (max-width:820px){.grid{grid-template-columns:1fr}.tiles,.stats{grid-template-columns:repeat(2,1fr)}}
</style></head><body><main>
<h1>Backhaul plan</h1>
<p class="muted">${result.byTruck.length} trucks finishing outbound loads, matched against ${meta.book} loads in our book and ${meta.board} load board posts${meta.mock ? "" : " read by Claude"}. Every plan is checked against hours of service and every appointment.</p>
<div class="tiles"><div class="tile"><b>${covered} of ${result.byTruck.length}</b>trucks covered</div><div class="tile"><b>${usd(revenue)}</b>added revenue</div><div class="tile"><b>${saved.toLocaleString("en-US")}</b>empty miles saved</div><div class="tile"><b>${usd(result.assigned.reduce((s, p) => s + p.profit_vs_empty_return, 0))}</b>better than running empty</div></div>
<div class="legend">Map:<i style="border-color:#155eef"></i>loaded<i style="border-color:#f79009;border-top-style:dashed"></i>empty<i style="border-color:#98a2b3;border-top-style:dashed"></i>straight run back empty</div>
${cards}
</main></body></html>`;
}
