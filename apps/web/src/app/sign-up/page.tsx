import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { SignUpForm } from "@/components/auth-forms";
import { PageTitle, Skeleton } from "@/components/ui";
import { getSessionUser } from "@/lib/auth";
import { getClubOptions, getSeasons } from "@/lib/data";
import { ERA_COOKIE, parseEraCookie } from "@/lib/era-cookie";
import { signUp } from "../account/actions";

export const metadata = { title: "Create an account" };

export default function SignUpPage() {
  return (
    <>
      <PageTitle sub="Save your club and the season you started watching, on every device.">Create an account</PageTitle>
      <Suspense fallback={<Skeleton lines={6} />}>
        <Form />
      </Suspense>
    </>
  );
}

async function Form() {
  if (await getSessionUser()) redirect("/account");
  // An era picked before signing up (kept in a cookie) starts the form off.
  const saved = parseEraCookie((await cookies()).get(ERA_COOKIE)?.value);
  const [clubs, seasons] = await Promise.all([getClubOptions(), getSeasons()]);
  return <SignUpForm action={signUp} clubs={clubs} seasons={seasons.map((s) => s.label).reverse()} initial={saved} />;
}
