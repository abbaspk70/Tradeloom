/**
 * How many browser errors this gateway turns into alerts an hour. The route is public, so
 * someone could send many different messages (each its own kind of alert): past the budget
 * a report is only logged until the next hour.
 */
export class BrowserAlertBudget {
  private hour = '';
  private used = 0;

  constructor(private readonly perHour: number) {}

  /** Whether this report may raise an alert; counts it when it may */
  take(now: Date = new Date()): boolean {
    // The UTC hour as a window for repeats, not a calendar rule (as alertJobId)
    const hour = now.toISOString().slice(0, 13);
    if (hour !== this.hour) {
      this.hour = hour;
      this.used = 0;
    }
    if (this.used >= this.perHour) return false;
    this.used += 1;
    return true;
  }
}
