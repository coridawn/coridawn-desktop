import { createSql } from "@indisoftpro/db";
import { getCompanyWorkEventsSince } from "@indisoftpro/services/work-hub";
import type { WorkTaskEventDto } from "@indisoftpro/contracts";

export interface WorkStreamNotification {
  type: "work_events" | "work_sync";
  seq: number;
  events: WorkTaskEventDto[];
  emittedAt: string;
}

type StreamListener = (payload: WorkStreamNotification) => void;

interface CompanyChannelState {
  listeners: Set<StreamListener>;
  timer: ReturnType<typeof setInterval> | null;
  lastSeq: number;
  pollUserId: string;
  polling: boolean;
  pollCount: number;
  lastPollAt: number | null;
}

const POLL_INTERVAL_MS = 1500; // <= 1 query / 1.5s (well within <= 1 query / 2s budget)

class WorkRealtimeHub {
  private readonly channels = new Map<string, CompanyChannelState>();
  private readonly sql = createSql();

  subscribe(
    companyId: string,
    userId: string,
    listener: StreamListener,
  ): () => void {
    let channel = this.channels.get(companyId);
    if (!channel) {
      channel = {
        listeners: new Set(),
        timer: null,
        lastSeq: 0,
        pollUserId: userId,
        polling: false,
        pollCount: 0,
        lastPollAt: null,
      };
      this.channels.set(companyId, channel);
    }

    channel.listeners.add(listener);
    channel.pollUserId = userId;

    if (!channel.timer) {
      channel.timer = setInterval(() => {
        void this.pollCompany(companyId);
      }, POLL_INTERVAL_MS);
    }

    return () => {
      const current = this.channels.get(companyId);
      if (!current) return;
      current.listeners.delete(listener);
      if (current.listeners.size === 0) {
        if (current.timer) {
          clearInterval(current.timer);
          current.timer = null;
        }
        this.channels.delete(companyId);
      }
    };
  }

  private async pollCompany(companyId: string): Promise<void> {
    const channel = this.channels.get(companyId);
    if (!channel || channel.polling || channel.listeners.size === 0) return;

    channel.polling = true;
    try {
      channel.pollCount += 1;
      channel.lastPollAt = Date.now();
      const { maxSeq, events } = await getCompanyWorkEventsSince(
        this.sql,
        { companyId, userId: channel.pollUserId },
        channel.lastSeq,
        30,
      );
      if (events.length > 0 || maxSeq > channel.lastSeq) {
        channel.lastSeq = Math.max(channel.lastSeq, maxSeq);
        const msg: WorkStreamNotification = {
          type: "work_events",
          seq: channel.lastSeq,
          events,
          emittedAt: new Date().toISOString(),
        };
        for (const fn of channel.listeners) {
          fn(msg);
        }
      }
    } catch {
      // Poller degrades silently on transient connection blips; native SSE retry recovers
    } finally {
      channel.polling = false;
    }
  }

  /**
   * Immediately broadcasts local write notifications across all tabs subscribed to `companyId`
   * so in-process propagation completes in milliseconds while still feeding `seq` catch-up.
   */
  notifyCompanyWorkEvent(companyId: string, seqHint?: number): void {
    const channel = this.channels.get(companyId);
    if (!channel || channel.listeners.size === 0) return;
    if (typeof seqHint === "number" && seqHint > channel.lastSeq) {
      channel.lastSeq = seqHint;
    }
    const msg: WorkStreamNotification = {
      type: "work_sync",
      seq: channel.lastSeq,
      events: [],
      emittedAt: new Date().toISOString(),
    };
    for (const fn of channel.listeners) {
      fn(msg);
    }
  }

  getStats(companyId?: string): {
    activeCompanies: number;
    subscribers: number;
    pollCount: number;
  } {
    if (companyId) {
      const ch = this.channels.get(companyId);
      return {
        activeCompanies: ch ? 1 : 0,
        subscribers: ch?.listeners.size ?? 0,
        pollCount: ch?.pollCount ?? 0,
      };
    }
    let subscribers = 0;
    let pollCount = 0;
    for (const ch of this.channels.values()) {
      subscribers += ch.listeners.size;
      pollCount += ch.pollCount;
    }
    return {
      activeCompanies: this.channels.size,
      subscribers,
      pollCount,
    };
  }
}

const g = globalThis as unknown as {
  __ispWorkRealtimeHub?: WorkRealtimeHub;
};

export function getWorkRealtimeHub(): WorkRealtimeHub {
  if (!g.__ispWorkRealtimeHub) {
    g.__ispWorkRealtimeHub = new WorkRealtimeHub();
  }
  return g.__ispWorkRealtimeHub;
}
