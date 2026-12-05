import { createHash } from "node:crypto";
import { and, desc, eq, inArray } from "drizzle-orm";
import { rawPayloads, type Db } from "@myera/db";

export type SourceName = (typeof rawPayloads.$inferInsert)["source"];

export const USER_AGENT = "MyEra/0.1 (+https://github.com/ynwaD00GAL/myera)";

export interface SourceResponse {
  status: number;
  body: string;
  fromCache: boolean;
  payloadId: number;
}

export interface GetOptions {
  /** Identity of the request in the cache; defaults to the URL. Never include secrets. */
  requestKey?: string;
  /**
   * How old a cached copy may be before it's refetched. Default Infinity: once
   * fetched, never fetched again (right for finished seasons).
   */
  maxAgeMs?: number;
  headers?: Record<string, string>;
  /** Validate a 200 body before caching it; rejected bodies are retried, then the call fails. */
  accept?: (body: string) => boolean;
  /**
   * Shrink a 200 body before it is cached (e.g. keep only the fields a job reads);
   * the stored, returned body is the shrunk one. Disables ETag revalidation.
   */
  store?: (body: string) => string;
}

export interface SourceClientOptions {
  /** Minimum gap between requests to this source. */
  minIntervalMs: number;
  ingestRunId?: number;
  fetchImpl?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
  maxRetries?: number;
}

/** Statuses worth caching: a 404 is a real answer ("no such file") too. */
const CACHEABLE = new Set([200, 404]);

/**
 * Polite, cached access to one outside source. Every response is stored in
 * raw_payloads; a cached copy is always preferred, so users never cause requests
 * and re-running a job costs nothing.
 */
export class SourceClient {
  readonly stats = { requests: 0, cacheHits: 0 };
  #lastRequestAt = 0;
  readonly #db: Db;
  readonly #source: SourceName;
  readonly #opts: Required<Omit<SourceClientOptions, "ingestRunId">> & { ingestRunId?: number };

  constructor(db: Db, source: SourceName, opts: SourceClientOptions) {
    this.#db = db;
    this.#source = source;
    this.#opts = {
      fetchImpl: fetch,
      sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
      maxRetries: 3,
      ...opts,
    };
  }

  async get(url: string, options: GetOptions = {}): Promise<SourceResponse> {
    const requestKey = options.requestKey ?? url;
    const maxAgeMs = options.maxAgeMs ?? Number.POSITIVE_INFINITY;

    const [cached] = await this.#db
      .select()
      .from(rawPayloads)
      .where(
        and(
          eq(rawPayloads.source, this.#source),
          eq(rawPayloads.requestKey, requestKey),
          inArray(rawPayloads.httpStatus, [...CACHEABLE]),
        ),
      )
      .orderBy(desc(rawPayloads.fetchedAt))
      .limit(1);

    if (cached && Date.now() - cached.fetchedAt.getTime() <= maxAgeMs) {
      this.stats.cacheHits++;
      return { status: cached.httpStatus, body: cached.body, fromCache: true, payloadId: cached.id };
    }

    const headers: Record<string, string> = { "user-agent": USER_AGENT, ...options.headers };
    if (cached?.etag && !options.store) headers["if-none-match"] = cached.etag;

    let res = await this.#fetchPolitely(url, headers);
    let body: string | undefined;
    // Some APIs report errors inside a 200 (e.g. Wikipedia's maxlag): never cache those.
    for (let attempt = 1; options.accept && res.status === 200; attempt++) {
      body = await res.text();
      if (options.accept(body)) break;
      if (attempt > this.#opts.maxRetries) throw new Error(`${this.#source}: unusable response for ${url}: ${body.slice(0, 200)}`);
      await this.#opts.sleep(Math.max(this.#opts.minIntervalMs, 1000) * 2 ** attempt);
      res = await this.#fetchPolitely(url, headers);
      body = undefined;
    }

    if (res.status === 304 && cached) {
      // Unchanged: record that we checked, without storing the body again.
      const [row] = await this.#db
        .update(rawPayloads)
        .set({ fetchedAt: new Date() })
        .where(eq(rawPayloads.id, cached.id))
        .returning({ id: rawPayloads.id });
      return { status: cached.httpStatus, body: cached.body, fromCache: true, payloadId: row!.id };
    }

    body ??= await res.text();
    if (!CACHEABLE.has(res.status)) {
      throw new Error(`${this.#source}: HTTP ${res.status} for ${url}`);
    }
    if (options.store && res.status === 200) body = options.store(body);

    const contentHash = createHash("sha256").update(body).digest("hex");
    const values = {
      source: this.#source,
      requestKey,
      url,
      httpStatus: res.status,
      contentType: res.headers.get("content-type"),
      etag: res.headers.get("etag"),
      lastModified: res.headers.get("last-modified"),
      contentHash,
      body,
      fetchedAt: new Date(),
      ingestRunId: this.#opts.ingestRunId,
    };
    // Same bytes as a stored copy: just refresh its fetch time.
    const [row] = await this.#db
      .insert(rawPayloads)
      .values(values)
      .onConflictDoUpdate({
        target: [rawPayloads.source, rawPayloads.requestKey, rawPayloads.contentHash],
        set: { fetchedAt: values.fetchedAt, etag: values.etag, httpStatus: values.httpStatus },
      })
      .returning({ id: rawPayloads.id });

    return { status: res.status, body, fromCache: false, payloadId: row!.id };
  }

  async #fetchPolitely(url: string, headers: Record<string, string>): Promise<Response> {
    for (let attempt = 0; ; attempt++) {
      const wait = this.#lastRequestAt + this.#opts.minIntervalMs - Date.now();
      if (wait > 0) await this.#opts.sleep(wait);
      this.#lastRequestAt = Date.now();
      this.stats.requests++;

      let res: Response | undefined;
      let error: unknown;
      try {
        res = await this.#opts.fetchImpl(url, { headers, signal: AbortSignal.timeout(30_000) });
      } catch (e) {
        error = e;
      }
      const retryable = !res || res.status === 429 || res.status >= 500;
      if (!retryable) return res!;
      if (attempt >= this.#opts.maxRetries) {
        if (res) return res;
        throw error;
      }
      // Back off: honour Retry-After when given, else exponential from the base gap.
      const retryAfter = Number(res?.headers.get("retry-after"));
      const backoff = Number.isFinite(retryAfter) && retryAfter > 0
        ? retryAfter * 1000
        : Math.max(this.#opts.minIntervalMs, 1000) * 2 ** (attempt + 1);
      await res?.body?.cancel();
      await this.#opts.sleep(backoff);
    }
  }
}
