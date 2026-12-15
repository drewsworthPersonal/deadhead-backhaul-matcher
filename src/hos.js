// Simplified FMCSA hours-of-service clock for a property-carrying driver:
// 11 hours driving and a 14 hour on-duty window per shift, a 30 minute break after 8 hours
// of driving, and a 10 hour off-duty reset. Enough to keep plans legal; not a compliance tool.
export const MAX_DRIVE = 11;
export const MAX_WINDOW = 14;
export const BREAK_AFTER = 8;
export const BREAK = 0.5;
export const RESET = 10;

const H = 36e5;

export class DriverClock {
  constructor(start, { driveLeft = MAX_DRIVE, windowLeft = MAX_WINDOW, sinceBreakLeft = BREAK_AFTER } = {}) {
    this.time = new Date(start);
    this.driveLeft = driveLeft;
    this.windowLeft = windowLeft;
    this.sinceBreakLeft = sinceBreakLeft;
    this.log = [];
  }

  #advance(hours, kind) {
    if (hours <= 0) return;
    this.log.push({ kind, start: new Date(this.time), hours: Math.round(hours * 100) / 100 });
    this.time = new Date(this.time.getTime() + hours * H);
  }

  rest() {
    this.#advance(RESET, "off duty (10 hour reset)");
    this.driveLeft = MAX_DRIVE;
    this.windowLeft = MAX_WINDOW;
    this.sinceBreakLeft = BREAK_AFTER;
  }

  drive(hours) {
    let left = hours;
    while (left > 1e-9) {
      if (this.driveLeft <= 1e-9 || this.windowLeft <= 1e-9) { this.rest(); continue; }
      if (this.sinceBreakLeft <= 1e-9) {
        this.#advance(BREAK, "30 minute break");
        this.windowLeft -= BREAK;
        this.sinceBreakLeft = BREAK_AFTER;
        continue;
      }
      const step = Math.min(left, this.driveLeft, this.windowLeft, this.sinceBreakLeft);
      this.#advance(step, "driving");
      this.driveLeft -= step;
      this.windowLeft -= step;
      this.sinceBreakLeft -= step;
      left -= step;
    }
    return this;
  }

  // Loading, unloading and other on-duty work. Needs window time but no drive time.
  work(hours, kind = "on duty") {
    if (this.windowLeft < hours) this.rest();
    this.#advance(hours, kind);
    this.windowLeft -= hours;
    // 30+ minutes not driving counts as the break.
    if (hours >= BREAK) this.sinceBreakLeft = BREAK_AFTER;
    return this;
  }

  // Waiting for an appointment. A wait of 10+ hours is a full reset.
  waitUntil(when) {
    const gap = (new Date(when).getTime() - this.time.getTime()) / H;
    if (gap <= 0) return this;
    if (gap >= RESET) {
      this.#advance(gap, "off duty (waiting, counts as reset)");
      this.driveLeft = MAX_DRIVE;
      this.windowLeft = MAX_WINDOW;
      this.sinceBreakLeft = BREAK_AFTER;
    } else {
      this.#advance(gap, "waiting");
      this.windowLeft -= gap;
      if (gap >= BREAK) this.sinceBreakLeft = BREAK_AFTER;
    }
    return this;
  }
}
