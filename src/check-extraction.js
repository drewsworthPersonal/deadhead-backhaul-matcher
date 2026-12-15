// Runs Claude on the load board posts and scores it field by field against the hand-checked answer key.
// Usage: npm run check-extraction
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parsePosts, compareLoads } from "./posts.js";

const root = fileURLToPath(new URL("..", import.meta.url));
const got = await parsePosts(readFileSync(`${root}/data/load-board-posts.txt`, "utf8"));
const expected = JSON.parse(readFileSync(`${root}/data/load-board-posts.expected.json`, "utf8"));
const { checked, correct, misses } = compareLoads(got, expected);
console.log(`${correct} of ${checked} fields correct (${Math.round((correct / checked) * 100)}%) across ${expected.length} posts.`);
for (const m of misses) console.log(`  ${m}`);
process.exitCode = misses.length ? 1 : 0;
