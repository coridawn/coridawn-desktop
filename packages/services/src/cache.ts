export interface CacheOptions {
  ttlSeconds?: number;
}

export interface CacheClient {
  readonly enabled: boolean;
  getJson<T>(key: string): Promise<T | null>;
  setJson<T>(key: string, value: T, opts?: CacheOptions): Promise<void>;
  del(key: string): Promise<void>;
  cached<T>(
    key: string,
    ttlSeconds: number,
    loader: () => Promise<T>,
  ): Promise<{ value: T; cacheHit: boolean }>;
}

/**
 * Optional Upstash Redis REST cache-aside wrapper.
 * Gracefully bypasses caching when UPSTASH_REDIS_REST_URL / UPSTASH_REDIS_REST_TOKEN
 * are unset or unreachable so local dev and zero-cost deployments never fail.
 */
export function createCacheClient(
  env: NodeJS.ProcessEnv = process.env,
  fetcher: typeof fetch = fetch,
): CacheClient {
  const url = env.UPSTASH_REDIS_REST_URL?.replace(/\/$/, "");
  const token = env.UPSTASH_REDIS_REST_TOKEN;
  const enabled = Boolean(url && token);

  async function command<T = unknown>(
    args: Array<string | number>,
  ): Promise<T | null> {
    if (!enabled || !url || !token) return null;
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 1800);
      const response = await fetcher(url, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(args),
        signal: controller.signal,
      });
      clearTimeout(timer);
      if (!response.ok) return null;
      const body = (await response.json()) as { result?: T };
      return body.result ?? null;
    } catch {
      return null;
    }
  }

  return {
    enabled,
    async getJson<T>(key: string): Promise<T | null> {
      const raw = await command<string | null>(["GET", key]);
      if (!raw || typeof raw !== "string") return null;
      try {
        return JSON.parse(raw) as T;
      } catch {
        return null;
      }
    },
    async setJson<T>(
      key: string,
      value: T,
      opts?: CacheOptions,
    ): Promise<void> {
      const ttl = opts?.ttlSeconds ?? 60;
      await command([
        "SET",
        key,
        JSON.stringify(value),
        "EX",
        Math.max(1, ttl),
      ]);
    },
    async del(key: string): Promise<void> {
      await command(["DEL", key]);
    },
    async cached<T>(
      key: string,
      ttlSeconds: number,
      loader: () => Promise<T>,
    ): Promise<{ value: T; cacheHit: boolean }> {
      if (enabled) {
        const hit = await this.getJson<T>(key);
        if (hit !== null) {
          return { value: hit, cacheHit: true };
        }
      }
      const fresh = await loader();
      if (enabled) {
        await this.setJson(key, fresh, { ttlSeconds });
      }
      return { value: fresh, cacheHit: false };
    },
  };
}
