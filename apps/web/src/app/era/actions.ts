"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getClubOptions, getSeasons } from "@/lib/data";
import { ERA_COOKIE } from "@/lib/era-cookie";

/** Save the visitor's club and start season, then open their era. */
export async function saveEra(formData: FormData) {
  const club = String(formData.get("club") ?? "");
  const from = String(formData.get("from") ?? "");
  const [clubs, seasons] = await Promise.all([getClubOptions(), getSeasons()]);
  if (!clubs.some((c) => c.slug === club) || !seasons.some((s) => s.label === from)) redirect("/era");
  (await cookies()).set(ERA_COOKIE, `${club}/${from}`, {
    path: "/",
    maxAge: 60 * 60 * 24 * 400,
    sameSite: "lax",
    httpOnly: true,
  });
  redirect(`/era/${club}/${from}`);
}

export async function clearEra() {
  (await cookies()).delete(ERA_COOKIE);
  redirect("/era");
}
