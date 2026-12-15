// Loads the fleet, our load book and the load board posts, matches backhauls and writes the plan.
// Usage: node src/run.js          (Claude parses the load board posts)
//        node src/run.js --mock   (uses the checked answer key instead of calling Claude)
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { matchFleet, central } from "./match.js";
import { parsePosts } from "./posts.js";
import { renderReport, dispatchMessage } from "./report.js";

const root = fileURLToPath(new URL("..", import.meta.url));
const read = (p) => readFileSync(`${root}/data/${p}`, "utf8");
const mock = process.argv.includes("--mock");

const trucks = JSON.parse(read("trucks.json"));
const book = JSON.parse(read("load-book.json"));
const board = mock ? JSON.parse(read("load-board-posts.expected.json")) : await parsePosts(read("load-board-posts.txt"));

const result = matchFleet(trucks, [...book, ...board]);

mkdirSync(`${root}/output`, { recursive: true });
writeFileSync(`${root}/output/plan.json`, JSON.stringify(result, null, 2));
writeFileSync(`${root}/output/report.html`, renderReport(result, { book: book.length, board: board.length, mock }));
const messages = result.byTruck.map((b) => dispatchMessage(b)).join("\n\n---\n\n");
writeFileSync(`${root}/output/dispatch-messages.txt`, messages + "\n");

console.log(`${trucks.length} trucks, ${book.length} loads in our book, ${board.length} load board posts${mock ? " (answer key, no Claude call)" : " parsed by Claude"}\n`);
for (const b of result.byTruck) {
  const p = b.pick;
  console.log(p
    ? `${b.truck.id}  ${p.load.padEnd(9)} ${p.lane.padEnd(36)} $${p.rate.toLocaleString("en-US")}  empty ${p.miles.empty} of ${p.miles.direct_empty} mi  ${b.truck.goal.type} ${central(p.goal_arrival)}`
    : `${b.truck.id}  no legal backhaul, run empty to ${b.truck.goal.city}`);
}
const saved = result.assigned.reduce((s, p) => s + p.miles.empty_saved, 0);
const revenue = result.assigned.reduce((s, p) => s + p.rate, 0);
console.log(`\n${result.assigned.length} of ${trucks.length} trucks covered, $${revenue.toLocaleString("en-US")} added revenue, ${saved.toLocaleString("en-US")} empty miles saved.`);
console.log("Wrote output/report.html, output/plan.json and output/dispatch-messages.txt");
