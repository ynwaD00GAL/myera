import { accounts, sessions, users, verifications } from "@myera/db";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";
import { io } from "next/cache";
import { headers } from "next/headers";
import { db } from "./db";

function createAuth() {
  return betterAuth({
    appName: "MyEra",
    // BETTER_AUTH_SECRET and BETTER_AUTH_URL come from the environment.
    database: drizzleAdapter(db(), {
      provider: "pg",
      schema: { user: users, session: sessions, account: accounts, verification: verifications },
    }),
    emailAndPassword: {
      enabled: true,
      minPasswordLength: 8,
      // No email provider yet, so addresses aren't verified and there's no reset link.
      requireEmailVerification: false,
    },
    session: {
      expiresIn: 60 * 60 * 24 * 30,
      updateAge: 60 * 60 * 24,
    },
    // Lets Better Auth set its cookies from Server Actions. Must be the last plugin.
    plugins: [nextCookies()],
  });
}

export type Auth = ReturnType<typeof createAuth>;

// Created on first use (never at build time, when there's no database), one per process.
const g = globalThis as unknown as { myeraAuth?: Auth };

export function auth(): Auth {
  g.myeraAuth ??= createAuth();
  return g.myeraAuth;
}

export interface SessionUser {
  id: string;
  name: string;
  email: string;
}

/** The signed-in user, or null. Reads the request's cookies, so call it inside <Suspense>. */
export async function getSessionUser(): Promise<SessionUser | null> {
  const requestHeaders = await headers();
  // Better Auth checks the session's expiry against new Date(): tell Next that this is
  // request-time work, so prerendering stops here instead of tripping over the clock.
  await io();
  const s = await auth().api.getSession({ headers: requestHeaders });
  return s ? { id: s.user.id, name: s.user.name, email: s.user.email } : null;
}
