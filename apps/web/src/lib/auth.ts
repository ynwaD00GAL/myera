import { accounts, sessions, users, verifications } from "@myera/db";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";
import { io } from "next/cache";
import { headers } from "next/headers";
import { db } from "./db";
import { emailEnabled, resetPasswordEmail, sendEmail } from "./email";

/** Password reset works when emails can be sent, or in development (links are logged). */
export function resetEnabled(): boolean {
  return emailEnabled() || process.env.NODE_ENV !== "production";
}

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
      // Addresses aren't verified yet (sign-up doesn't send an email).
      requireEmailVerification: false,
      ...(resetEnabled() && {
        sendResetPassword: async ({ user, url }) => {
          if (!emailEnabled()) {
            // Development without a Resend key: the link goes to the server console instead.
            console.info(`[auth] password reset link for ${user.email}: ${url}`);
            return;
          }
          // Not awaited by the request, so the response time doesn't reveal whether the address exists.
          void sendEmail(resetPasswordEmail(user.email, user.name, url)).catch((e) =>
            console.error("[auth] couldn't send the password reset email:", e),
          );
        },
        resetPasswordTokenExpiresIn: 60 * 60,
        // A reset signs the account out everywhere, in case someone else had the old password.
        revokeSessionsOnPasswordReset: true,
      }),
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
  try {
    const s = await auth().api.getSession({ headers: requestHeaders });
    return s ? { id: s.user.id, name: s.user.name, email: s.user.email } : null;
  } catch (e) {
    // Every page's header asks for the session, so a broken auth setup (e.g. no
    // BETTER_AUTH_SECRET in production) must not take the stats pages down with it:
    // log it and treat the visitor as signed out. Sign-in itself still reports the error.
    console.error("[auth] couldn't read the session; treating the visitor as signed out:", e);
    return null;
  }
}
