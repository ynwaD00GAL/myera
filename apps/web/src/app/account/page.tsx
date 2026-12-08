import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { AccountEraForm } from "@/components/auth-forms";
import { Card, PageTitle, Skeleton } from "@/components/ui";
import { getFollow } from "@/lib/account";
import { getSessionUser } from "@/lib/auth";
import { getClubOptions, getSeasons } from "@/lib/data";
import { saveAccountEra, signOut } from "./actions";

export const metadata = { title: "Your account" };

export default function AccountPage() {
  return (
    <Suspense fallback={<Skeleton lines={8} />}>
      <Account />
    </Suspense>
  );
}

async function Account() {
  const user = await getSessionUser();
  if (!user) redirect("/sign-in?next=/account");
  const [era, clubs, seasons] = await Promise.all([getFollow(user.id), getClubOptions(), getSeasons()]);
  const club = era && clubs.find((c) => c.slug === era.club);

  return (
    <>
      <PageTitle sub={user.email}>{user.name}</PageTitle>
      <div className="grid gap-6 md:grid-cols-2">
        <Card title="Your era">
          {era && club ? (
            <p className="mb-4 text-sm">
              <Link href={`/era/${era.club}/${era.from}`} className="font-semibold hover:underline">
                {club.name} since {era.from} →
              </Link>
            </p>
          ) : (
            <p className="mb-4 text-sm text-foreground/60">You haven&apos;t picked a club yet.</p>
          )}
          <AccountEraForm
            action={saveAccountEra}
            clubs={clubs}
            seasons={seasons.map((s) => s.label).reverse()}
            initial={era}
            submitLabel={era ? "Save changes" : "Save"}
          />
        </Card>
        <Card title="Signing out">
          <p className="mb-4 text-sm text-foreground/60">Signs you out on this device. Your club and season stay saved.</p>
          <form action={signOut}>
            <button className="rounded-md border border-foreground/20 px-4 py-2 text-sm font-semibold hover:bg-foreground/5">Sign out</button>
          </form>
        </Card>
      </div>
    </>
  );
}
