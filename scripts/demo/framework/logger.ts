import type { DemoPhaseTiming } from "./types";

export class DemoLogger {
  private readonly startedAt = Date.now();
  private readonly phases: DemoPhaseTiming[] = [];

  constructor(private readonly quiet = false) {}

  info(message: string): void {
    if (!this.quiet) {
      console.log(`[demo] ${message}`);
    }
  }

  async phase<T>(
    name: string,
    fn: () => Promise<T>,
    details?: (result: T) => string | undefined,
  ): Promise<T> {
    const t0 = Date.now();
    this.info(`-> ${name}...`);
    const result = await fn();
    const durationMs = Date.now() - t0;
    const summary = details ? details(result) : undefined;
    this.phases.push({ name, durationMs, details: summary });
    this.info(
      `OK ${name} (${(durationMs / 1000).toFixed(2)}s)${summary ? ` — ${summary}` : ""}`,
    );
    return result;
  }

  getTimings(): DemoPhaseTiming[] {
    return [...this.phases];
  }

  totalDurationMs(): number {
    return Date.now() - this.startedAt;
  }
}
