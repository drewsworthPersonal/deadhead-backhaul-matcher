# Deadhead backhaul matcher

Finds paying return loads for trucks that would otherwise drive home empty. A load qualifies only if it moves the truck toward home or its next pickup, matches the equipment, keeps the driver legal on hours of service, makes every appointment, and still gets the truck home or to its next pickup on time.

Built as a portfolio project with a made-up carrier (Lone Star Haulers, based in Dallas), fake trucks and fake loads.

![Backhaul plan](docs/screenshots/plan.jpg)

## The problem

Every truck that delivers far from home faces the same question: take a load back, or run empty? Empty miles cost about $2 a mile in fuel, driver pay and wear. Dispatchers check load boards by hand, eyeball the map, and do hours-of-service math in their heads. A load that looks perfect can make the driver late for Monday's pickup, or run out of hours a few hours short of the delivery.

## How it works

1. **Collects candidate loads** from two places: loads we already have in our own book (JSON export from the TMS) and load board posts, which arrive as messy text. Claude turns each post into a structured load, with cities limited to a known list so every load can be routed.
2. **Screens each truck and load pair:**
   - equipment and weight match
   - pickup within 175 empty miles of where the truck unloads
   - delivers closer to home or the next pickup
   - total route no more than 35% longer than driving straight back
3. **Runs the driver's clock** through the whole trip: unload, empty miles to the pickup, wait for the window, load, loaded miles, delivery appointment, unload, and the run to home or the next pickup. The clock applies the 11 hour driving limit, the 14 hour window, the 30 minute break after 8 hours of driving and 10 hour resets, starting from the hours the driver actually has left.
4. **Ranks and assigns.** Each plan is scored by how much better it is than running empty (rate minus the cost of the extra miles). Loads are assigned best first, so one load never goes to two trucks.
5. **Explains everything.** The report shows the pick, alternatives that also work, near misses with the exact reason ("delivers Dec 18, 3:25 AM CT, after the appointment closes Dec 17, 6:00 PM CT"), and a route map. Each driver gets a plain-English message with times.

## Sample run

```
5 trucks, 6 loads in our book, 7 load board posts

T101  LS-6101   Birmingham, AL to Dallas, TX         $2,150  empty 165 of 849 mi  home Dec 18, 10:12 AM CT
T102  LS-6102   Memphis, TN to Houston, TX           $2,400  empty 0 of 572 mi    next pickup Dec 17, 12:56 PM CT
T103  BH-88262  Denver, CO to Oklahoma City, OK      $1,600  empty 225 of 782 mi  home Dec 18, 6:54 AM CT
T104  no legal backhaul, run empty to Dallas, TX
T105  LS-6106   Kansas City, MO to Wichita, KS       $950    empty 181 of 352 mi  next pickup Dec 17, 9:50 AM CT

4 of 5 trucks covered, $7,100 added revenue, 1,984 empty miles saved.
```

T104 is the honest answer: both flatbed loads heading toward Dallas would get the driver home the next evening instead of by 10 PM, so the plan says run empty.

A driver message:

```
T101 (Driver A): Backhaul booked, load LS-6101.
After you unload LS-5001 in Atlanta, GA, run 165 miles empty to Birmingham, AL and pick up at Dec 17, 6:00 AM CT.
Deliver in Dallas, TX at Dec 18, 8:12 AM CT. That puts you home, free after unloading about Dec 18, 10:12 AM CT.
That leaves 8.8 hours to spare before Dec 18, 8:00 PM CT. Hours of service breaks are built into these times.
```

## Design choices

- **Claude reads, code decides.** The model only turns messy posts into structured loads. Distance, timing, hours of service and ranking are plain code with tests, so a dispatcher can trust and audit every answer.
- **Measured extraction.** `npm run check-extraction` scores Claude's parsing field by field against a hand-checked answer key, so a prompt or model change can be judged with a number.
- **Every rejection has a reason.** Dispatchers trust a tool that shows its work, especially when it says no.
- **Simple, swappable pieces.** Miles come from city coordinates with a road factor. In production, swap `milesBetween()` for PC*MILER or a maps API, and read trucks and loads from the TMS and ELD instead of JSON files.

## Run it

```bash
npm install
npm test                  # hours of service, matching rules and extraction scoring
npm run demo              # full run using the answer key for the load board posts, no API key
npm start                 # full run with Claude reading the load board posts
npm run check-extraction  # score Claude's parsing against the answer key
```

`npm start` and `check-extraction` need Anthropic credentials: set `ANTHROPIC_API_KEY`, or sign in once with `ant auth login`. Open `output/report.html` after a run.

## Files

| Path | What it is |
|---|---|
| `src/match.js` | Screening, trip timing, ranking and assignment |
| `src/hos.js` | Hours-of-service driver clock |
| `src/geo.js` | City coordinates and mileage |
| `src/posts.js` | Claude load board parsing and the extraction scorer |
| `src/report.js` | HTML plan with route maps, and driver messages |
| `data/` | Fleet, our load book, raw load board posts and the answer key |
| `test/` | Unit tests |

The hours-of-service clock is a planning aid built on the main property-carrying rules. It is not a compliance tool and does not cover every exception (split sleeper, adverse conditions, the 60/70 hour limit).
