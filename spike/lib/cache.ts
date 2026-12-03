// Polite, cached HTTP fetch for the Phase 0 spike.
// - Every response body is saved under spike/raw/ (keyed by URL hash) with a .meta.json.
// - A URL is downloaded at most once; re-runs read from disk.
// - Requests to the same host are spaced at least `minIntervalMs` apart.
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const RAW_DIR = join(dirname(fileURLToPath(import.meta.url)), "..", "raw");
const USER_AGENT = "MyEra-spike/0.1 (+https://github.com/ynwaD00GAL/myera)";
const lastRequestByHost = new Map<string, number>();

export interface CachedResponse {
  url: string;
  status: number;
  body: string;
  fromCache: boolean;
}

function keyFor(url: string): string {
  return createHash("sha256").update(url).digest("hex").slice(0, 24);
}

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

export async function cachedFetch(
  url: string,
  opts: { minIntervalMs?: number; headers?: Record<string, string> } = {},
): Promise<CachedResponse> {
  mkdirSync(RAW_DIR, { recursive: true });
  const key = keyFor(url);
  const bodyPath = join(RAW_DIR, `${key}.body`);
  const metaPath = join(RAW_DIR, `${key}.meta.json`);

  if (existsSync(metaPath)) {
    const meta = JSON.parse(readFileSync(metaPath, "utf8"));
    const body = existsSync(bodyPath) ? readFileSync(bodyPath, "utf8") : "";
    return { url, status: meta.status, body, fromCache: true };
  }

  const host = new URL(url).host;
  const minInterval = opts.minIntervalMs ?? 2000;
  const wait = (lastRequestByHost.get(host) ?? 0) + minInterval - Date.now();
  if (wait > 0) await sleep(wait);
  lastRequestByHost.set(host, Date.now());

  const res = await fetch(url, { headers: { "User-Agent": USER_AGENT, ...opts.headers } });
  const buf = Buffer.from(await res.arrayBuffer());
  // football-data.co.uk CSVs are latin1 in older seasons; decode leniently.
  const body = buf.toString(isUtf8(buf) ? "utf8" : "latin1");

  // Only cache definitive answers (200 / 404); retry transient errors next run.
  if (res.status === 200 || res.status === 404) {
    writeFileSync(bodyPath, body, "utf8");
    writeFileSync(
      metaPath,
      JSON.stringify({ url, status: res.status, fetchedAt: new Date().toISOString(),
        etag: res.headers.get("etag"), contentType: res.headers.get("content-type") }, null, 2),
    );
  }
  return { url, status: res.status, body, fromCache: false };
}

function isUtf8(buf: Buffer): boolean {
  try {
    new TextDecoder("utf-8", { fatal: true }).decode(buf);
    return true;
  } catch {
    return false;
  }
}
