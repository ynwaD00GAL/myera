"use server";

import { isAPIError } from "better-auth/api";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { getFollow, saveFollow, validEra } from "@/lib/account";
import { auth, getSessionUser } from "@/lib/auth";
import { THEME_COOKIE } from "@/lib/club-colors";
import { ERA_COOKIE } from "@/lib/era-cookie";

export interface FormState {
  error?: string;
  /** What the user typed (never the password), so the form keeps it after an error. */
  values?: Record<string, string>;
}

const field = (f: FormData, name: string) => String(f.get(name) ?? "").trim();

/** Where to go after signing in: a path on this site, never another host. */
function safeNext(next: string): string | null {
  return next.startsWith("/") && !next.startsWith("//") && !next.startsWith("/\\") ? next : null;
}

function authError(e: unknown, fallback: string): string {
  if (!isAPIError(e)) throw e;
  return (e.body as { message?: string } | undefined)?.message ?? fallback;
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
