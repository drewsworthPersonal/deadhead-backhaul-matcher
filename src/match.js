// Matching engine: for each truck finishing an outbound load, find return loads that are
// on the way to its goal (home or next pickup), legal on hours of service, and on time.
import { milesBetween, driveHours } from "./geo.js";
import { DriverClock } from "./hos.js";

export const SETTINGS = {
  maxDeadheadToPickup: 175,   // empty miles from the drop to the backhaul pickup
  maxDetourRatio: 1.35,        // total route miles vs driving straight to the goal
  unloadHours: 2,
  loadHours: 2,
  costPerMile: 2.1,            // fuel, driver pay, wear; used to compare against going home empty
  goalBufferHours: 1,          // arrive at least this early for home-by or next pickup
};

const fmt = (d) => new Date(d).toISOString();
export const central = (d) => new Date(d).toLocaleString("en-US", { timeZone: "America/Chicago", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) + " CT";

export function planBackhaul(truck, load, s = SETTINGS) {
  const reasons = [];
  if (load.equipment !== truck.equipment) reasons.push(`needs ${load.equipment}, truck is ${truck.equipment}`);
  if (load.weight_lbs > truck.max_weight_lbs) reasons.push(`weighs ${load.weight_lbs} lbs, truck max ${truck.max_weight_lbs}`);

  const goal = truck.goal.city;
  const direct = milesBetween(truck.drop.city, goal);
  const toPickup = milesBetween(truck.drop.city, load.origin);
  const loaded = milesBetween(load.origin, load.destination);
  const toGoal = milesBetween(load.destination, goal);
  const route = toPickup + loaded + toGoal;
  const emptyMiles = toPickup + toGoal;

  if (toPickup > s.maxDeadheadToPickup) reasons.push(`pickup is ${toPickup} empty miles from the drop (max ${s.maxDeadheadToPickup})`);
  if (milesBetween(load.destination, goal) >= direct) reasons.push(`delivers no closer to ${goal}`);
  if (direct > 0 && route / direct > s.maxDetourRatio) reasons.push(`detour ${Math.round((route / direct - 1) * 100)}% over the straight run to ${goal}`);
  if (reasons.length) return { ok: false, truck: truck.id, load: load.id, reasons };

  // Time the whole trip on the driver's clock.
  const clock = new DriverClock(truck.drop.eta, truck.hos);
  clock.work(s.unloadHours, "unloading outbound load");
  clock.drive(driveHours(toPickup));
  if (clock.time > new Date(load.pickup.latest)) {
    return { ok: false, near_miss: true, truck: truck.id, load: load.id, reasons: [`reaches pickup ${central(clock.time)}, after the window closes ${central(load.pickup.latest)}`] };
  }
  clock.waitUntil(load.pickup.earliest);
  const pickupAt = new Date(clock.time);
  clock.work(s.loadHours, "loading");
  clock.drive(driveHours(loaded));
  clock.waitUntil(load.delivery.earliest);
  if (clock.time > new Date(load.delivery.latest)) {
    return { ok: false, near_miss: true, truck: truck.id, load: load.id, reasons: [`delivers ${central(clock.time)}, after the appointment closes ${central(load.delivery.latest)}`] };
  }
  const deliverAt = new Date(clock.time);
  clock.work(s.unloadHours, "unloading backhaul");
  clock.drive(driveHours(toGoal));
  const deadline = new Date(new Date(truck.goal.by).getTime() - s.goalBufferHours * 36e5);
  if (clock.time > deadline) {
    const label = truck.goal.type === "home" ? "home" : "the next pickup";
    return { ok: false, near_miss: true, truck: truck.id, load: load.id, reasons: [`reaches ${label} ${central(clock.time)}, needs to be there by ${central(truck.goal.by)}`] };
  }

  const extraMiles = route - direct;
  const profit = Math.round(load.rate - extraMiles * s.costPerMile);
  return {
    ok: true,
    truck: truck.id,
    load: load.id,
    source: load.source,
    lane: `${load.origin} to ${load.destination}`,
    rate: load.rate,
    miles: { direct_empty: direct, to_pickup: toPickup, loaded, to_goal: toGoal, total: route, empty: emptyMiles, empty_saved: direct - emptyMiles },
    profit_vs_empty_return: profit,
    rate_per_loaded_mile: Math.round((load.rate / Math.max(loaded, 1)) * 100) / 100,
    pickup_at: fmt(pickupAt),
    deliver_at: fmt(deliverAt),
    goal_arrival: fmt(clock.time),
    slack_hours: Math.round(((deadline - clock.time) / 36e5) * 10) / 10,
    timeline: clock.log,
  };
}

// Score every truck against every load, then assign greedily by profit so no load goes to two trucks.
export function matchFleet(trucks, loads, s = SETTINGS) {
  const plans = [];
  const rejected = [];
  for (const t of trucks) for (const l of loads) {
    const p = planBackhaul(t, l, s);
    (p.ok ? plans : rejected).push(p);
  }
  plans.sort((a, b) => b.profit_vs_empty_return - a.profit_vs_empty_return);
  const usedTrucks = new Set(), usedLoads = new Set(), assigned = [];
  for (const p of plans) {
    if (usedTrucks.has(p.truck) || usedLoads.has(p.load)) continue;
    assigned.push(p);
    usedTrucks.add(p.truck);
    usedLoads.add(p.load);
  }
  const options = (truckId) => plans.filter((p) => p.truck === truckId);
  return {
    assigned,
    byTruck: trucks.map((t) => ({
      truck: t,
      pick: assigned.find((p) => p.truck === t.id) || null,
      alternatives: options(t.id).filter((p) => !assigned.includes(p)).slice(0, 3),
      rejected: rejected.filter((r) => r.truck === t.id),
    })),
  };
}
