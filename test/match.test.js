import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { planBackhaul, matchFleet } from "../src/match.js";
import { DriverClock } from "../src/hos.js";
import { milesBetween } from "../src/geo.js";
import { compareLoads } from "../src/posts.js";

const read = (p) => JSON.parse(readFileSync(new URL(`../data/${p}`, import.meta.url), "utf8"));

const truck = (over = {}) => ({
  id: "T1", driver: "Test", equipment: "dry van", max_weight_lbs: 44000,
  drop: { load: "X", city: "Atlanta, GA", eta: "2026-12-16T08:00:00-06:00" },
  hos: { driveLeft: 11, windowLeft: 14 },
  goal: { type: "home", city: "Dallas, TX", by: "2026-12-19T20:00:00-06:00" },
  ...over,
});
const load = (over = {}) => ({
  id: "L1", source: "test", origin: "Birmingham, AL", destination: "Dallas, TX", equipment: "dry van", weight_lbs: 30000, rate: 2000,
  pickup: { earliest: "2026-12-16T14:00:00-06:00", latest: "2026-12-16T20:00:00-06:00" },
  delivery: { earliest: "2026-12-17T06:00:00-06:00", latest: "2026-12-18T20:00:00-06:00" },
  ...over,
});

test("hours of service: 11 hours of driving max, then a 10 hour reset", () => {
  const c = new DriverClock("2026-12-16T00:00:00Z").drive(15);
  const driving = c.log.filter((l) => l.kind === "driving").reduce((s, l) => s + l.hours, 0);
  assert.equal(Math.round(driving), 15);
  assert.ok(c.log.some((l) => l.kind.startsWith("off duty")));
  assert.ok(c.log.some((l) => l.kind === "30 minute break"));
  // 15 h driving + 0.5 h break + 10 h reset
  assert.equal((c.time - new Date("2026-12-16T00:00:00Z")) / 36e5, 25.5);
});

test("hours of service: a short shift left forces a reset sooner", () => {
  const fresh = new DriverClock("2026-12-16T00:00:00Z").drive(5);
  const tired = new DriverClock("2026-12-16T00:00:00Z", { driveLeft: 2, windowLeft: 3 }).drive(5);
  assert.ok(tired.time > fresh.time);
});

test("a load on the way home that fits the schedule is accepted", () => {
  const p = planBackhaul(truck(), load());
  assert.equal(p.ok, true);
  assert.ok(p.miles.empty < p.miles.direct_empty);
  assert.ok(p.slack_hours >= 0);
});

test("wrong equipment and overweight loads are ruled out", () => {
  assert.match(planBackhaul(truck(), load({ equipment: "reefer" })).reasons[0], /needs reefer/);
  assert.ok(planBackhaul(truck(), load({ weight_lbs: 47000 })).reasons.some((r) => /weighs/.test(r)));
});

test("a load that heads away from home is ruled out", () => {
  const p = planBackhaul(truck(), load({ origin: "Atlanta, GA", destination: "Jacksonville, FL" }));
  assert.equal(p.ok, false);
  assert.ok(p.reasons.some((r) => /no closer/.test(r)));
});

test("a load that would make the driver late getting home is a near miss", () => {
  const p = planBackhaul(truck({ goal: { type: "home", city: "Dallas, TX", by: "2026-12-17T12:00:00-06:00" } }), load());
  assert.equal(p.ok, false);
  assert.equal(p.near_miss, true);
  assert.match(p.reasons[0], /reaches home/);
});

test("a missed delivery appointment is caught", () => {
  const p = planBackhaul(truck(), load({ delivery: { earliest: "2026-12-16T18:00:00-06:00", latest: "2026-12-16T22:00:00-06:00" } }));
  assert.equal(p.ok, false);
  assert.match(p.reasons[0], /delivers .* after the appointment/);
});

test("one load is never given to two trucks", () => {
  const r = matchFleet([truck({ id: "A" }), truck({ id: "B" })], [load()]);
  assert.equal(r.assigned.length, 1);
});

test("mileage is symmetric and zero within a city", () => {
  assert.equal(milesBetween("Dallas, TX", "Houston, TX"), milesBetween("Houston, TX", "Dallas, TX"));
  assert.equal(milesBetween("Dallas, TX", "Dallas, TX"), 0);
});

test("sample fleet: 4 of 5 trucks covered, T104 runs home empty", () => {
  const r = matchFleet(read("trucks.json"), [...read("load-book.json"), ...read("load-board-posts.expected.json")]);
  assert.equal(r.assigned.length, 4);
  assert.equal(r.byTruck.find((b) => b.truck.id === "T104").pick, null);
});

test("extraction scoring counts each wrong field", () => {
  const expected = read("load-board-posts.expected.json");
  assert.equal(compareLoads(expected, expected).misses.length, 0);
  const wrong = structuredClone(expected);
  wrong[0].rate = 1;
  assert.equal(compareLoads(wrong, expected).misses.length, 1);
});
