"use server";

import { isAPIError } from "better-auth/api";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { getFollow, saveFollow, validEra } from "@/lib/account";
import { auth, getSessionUser, resetEnabled } from "@/lib/auth";
import { THEME_COOKIE } from "@/lib/club-colors";
import { ERA_COOKIE } from "@/lib/era-cookie";

export interface FormState {
  error?: string;
  /** Shown instead of the form once it has done its job. */
  done?: string;
  /** What the user typed (never the password), so the form keeps it after an error. */
  values?: Record<string, string>;
}

const field = (f: FormData, name: string) => String(f.get(name) ?? "").trim();

/** Where to go after signing in: a path on this site, never another host. */
function safeNext(next: string): string | null {
  return next.startsWith("/") && !next.startsWith("//") && !next.startsWith("/\\") ? next : null;
}

function authError(e: unknown, fallback: string): string {
  if (isAPIError(e)) return (e.body as { message?: string } | undefined)?.message ?? fallback;
  // Not the user's fault (e.g. the server's auth settings are missing): log it and say so,
  // rather than crashing the page.
  console.error("[auth]", e);
  return "Accounts aren't working on the server right now. Please try again later.";
}

/** Remembers the user's club so the page can be themed before it paints. */
async function setTheme(club: string | null) {
  const jar = await cookies();
  if (club) jar.set(THEME_COOKIE, club, { path: "/", maxAge: 60 * 60 * 24 * 400, sameSite: "lax" });
  else jar.delete(THEME_COOKIE);
}

/** Create an account together with the user's club and start season. */
export async function signUp(_: FormState, form: FormData): Promise<FormState> {
  const name = field(form, "name");
  const email = field(form, "email").toLowerCase();
  const password = String(form.get("password") ?? "");
  const club = field(form, "club");
  const from = field(form, "from");
  const values = { name, email, club, from };

  if (!name) return { error: "Enter your name.", values };
  if (!(await validEra(club, from))) return { error: "Pick your club and the season you started watching.", values };

  let userId: string;
  try {
    const r = await auth().api.signUpEmail({ body: { name, email, password }, headers: await headers() });
    userId = r.user.id;
  } catch (e) {
    return { error: authError(e, "Couldn't create the account."), values };
  }
  await saveFollow(userId, { club, from });
  await setTheme(club);
  (await cookies()).delete(ERA_COOKIE); // the account now holds the era
  redirect(`/era/${club}/${from}`);
}

export async function signIn(_: FormState, form: FormData): Promise<FormState> {
  const email = field(form, "email").toLowerCase();
  const password = String(form.get("password") ?? "");
  const next = safeNext(field(form, "next"));

  let userId: string;
  try {
    const r = await auth().api.signInEmail({ body: { email, password }, headers: await headers() });
    userId = r.user.id;
  } catch (e) {
    return { error: authError(e, "Couldn't sign in."), values: { email, next: next ?? "" } };
  }
  const era = await getFollow(userId);
  await setTheme(era?.club ?? null);
  if (!era) redirect("/welcome");
  redirect(next ?? `/era/${era.club}/${era.from}`);
}

export async function signOut() {
  await auth().api.signOut({ headers: await headers() });
  await setTheme(null);
  redirect("/");
}

// Reset emails per address and per client, kept in memory (one web process). Stops someone
// flooding an inbox or burning the Resend quota; Better Auth's own rate limit only covers
// its HTTP endpoints, not these Server Actions.
const resetRequests = new Map<string, number[]>();
function tooManyResets(key: string, max: number, windowMs: number): boolean {
  const now = Date.now();
  const recent = (resetRequests.get(key) ?? []).filter((t) => now - t < windowMs);
  if (recent.length >= max) return true;
  resetRequests.set(key, [...recent, now]);
  if (resetRequests.size > 10_000) resetRequests.clear();
  return false;
}

const RESET_SENT =
  "If there's an account for that address, we've sent it a link to choose a new password. It expires in an hour. Check your spam folder if it doesn't arrive in a few minutes.";

/** Email a password reset link. The answer is the same whether or not the account exists. */
export async function requestPasswordReset(_: FormState, form: FormData): Promise<FormState> {
  const email = field(form, "email").toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: "Enter your email address.", values: { email } };
  if (!resetEnabled()) return { error: "Password reset by email isn't set up on this site yet.", values: { email } };

  const h = await headers();
  const client = h.get("cf-connecting-ip") ?? h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "local";
  if (tooManyResets(`ip:${client}`, 5, 15 * 60_000)) {
    return { error: "Too many reset requests. Try again in a few minutes.", values: { email } };
  }
  // A repeat for the same address within a few minutes is answered without another email.
  if (!tooManyResets(`email:${email}`, 1, 3 * 60_000)) {
    try {
      await auth().api.requestPasswordReset({ body: { email, redirectTo: "/reset-password" }, headers: h });
    } catch (e) {
      return { error: authError(e, "Couldn't send the reset email."), values: { email } };
    }
  }
  return { done: RESET_SENT };
}

/** Set a new password from the emailed link's token, then sign in with it. */
export async function resetPassword(_: FormState, form: FormData): Promise<FormState> {
  const token = field(form, "token");
  const password = String(form.get("password") ?? "");
  const confirm = String(form.get("confirm") ?? "");
  if (password !== confirm) return { error: "The two passwords don't match." };
  try {
    await auth().api.resetPassword({ body: { token, newPassword: password }, headers: await headers() });
  } catch (e) {
    const message = authError(e, "Couldn't change the password.");
    return { error: /token/i.test(message) ? "This reset link has expired or was already used. Ask for a new one." : message };
  }
  redirect("/sign-in?reset=1");
}

/** Save the signed-in user's club and start season (onboarding and settings). */
export async function saveAccountEra(_: FormState, form: FormData): Promise<FormState> {
  const user = await getSessionUser();
  if (!user) redirect("/sign-in");
  const club = field(form, "club");
  const from = field(form, "from");
  if (!(await validEra(club, from))) {
    return { error: "Pick your club and the season you started watching.", values: { club, from } };
  }
  await saveFollow(user.id, { club, from });
  await setTheme(club);
  redirect(`/era/${club}/${from}`);
}
