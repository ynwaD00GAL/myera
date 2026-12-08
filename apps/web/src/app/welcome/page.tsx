import { redirect } from "next/navigation";
import { Suspense } from "react";
import { AccountEraForm } from "@/components/auth-forms";
import { PageTitle, Skeleton } from "@/components/ui";
import { getFollow } from "@/lib/account";
import { getSessionUser } from "@/lib/auth";
import { getClubOptions, getSeasons } from "@/lib/data";
import { saveAccountEra } from "../account/actions";

export const metadata = { title: "Welcome" };

/** For a signed-in user who hasn't picked a club yet (e.g. an account made outside the sign-up form). */
export default function WelcomePage() {
  return (
    <>
      <PageTitle sub="Pick your club and the season you started watching. The site takes on your club's colours.">
        Welcome to MyEra
      </PageTitle>
      <Suspense fallback={<Skeleton lines={4} />}>
        <Form />
      </Suspense>
    </>
  );
}

async function Form() {
  const user = await getSessionUser();
  if (!user) redirect("/sign-in?next=/welcome");
  const era = await getFollow(user.id);
  if (era) redirect(`/era/${era.club}/${era.from}`);
  const [clubs, seasons] = await Promise.all([getClubOptions(), getSeasons()]);
  return (
    <AccountEraForm action={saveAccountEra} clubs={clubs} seasons={seasons.map((s) => s.label).reverse()} submitLabel="Show my era" />
  );
}
