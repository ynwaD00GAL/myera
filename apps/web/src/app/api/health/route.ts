import { connection } from "next/server";

// Liveness check for Docker / Unraid / uptime monitors.
// connection() makes this run per request instead of being prerendered at build time.
export async function GET() {
  await connection();
  return Response.json({ status: "ok", app: "myera", time: new Date().toISOString() });
}
