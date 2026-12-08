"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { saveFollow, validEra } from "@/lib/account";
import { getSessionUser } from "@/lib/auth";
import { THEME_COOKIE } from "@/lib/club-colors";
import { ERA_COOKIE } from "@/lib/era-cookie";

/**
 * Save the visitor's club and start season, then open their era: to the account when
 * signed in (which also changes the site's colours), otherwise to a cookie.
 */
export async function saveEra(formData: FormData) {
  const club = String(formData.get("club") ?? "");
  const from = String(formData.get("from") ?? "");
  if (!(await validEra(club, from))) redirect("/era");
  const jar = await cookies();
  const user = await getSessionUser();
  if (user) {
    await saveFollow(user.id, { club, from });
    jar.set(THEME_COOKIE, club, { path: "/", maxAge: 60 * 60 * 24 * 400, sameSite: "lax" });
  } else {
    jar.set(ERA_COOKIE, `${club}/${from}`, {
      path: "/",
      maxAge: 60 * 60 * 24 * 400,
      sameSite: "lax",
      httpOnly: true,
    });
  }
  redirect(`/era/${club}/${from}`);
}
