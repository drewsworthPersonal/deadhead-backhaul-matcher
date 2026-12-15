// Quick console view of the matcher on the sample data (no Claude call).
import { readFileSync } from "node:fs";
import { matchFleet } from "../src/match.js";

const read = (p) => JSON.parse(readFileSync(new URL(`../data/${p}`, import.meta.url), "utf8"));
const r = matchFleet(read("trucks.json"), [...read("load-book.json"), ...read("load-board-posts.expected.json")]);
for (const b of r.byTruck) {
  const p = b.pick;
  console.log(b.truck.id, "PICK", p ? `${p.load} ${p.lane} profit $${p.profit_vs_empty_return} slack ${p.slack_hours}h empty ${p.miles.empty}/${p.miles.direct_empty}` : "none");
  for (const a of b.alternatives) console.log("   alt", a.load, a.lane, a.profit_vs_empty_return, a.slack_hours);
  for (const x of b.rejected) console.log("   x", x.load, x.reasons.join("; "));
}
