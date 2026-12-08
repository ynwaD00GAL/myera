import Link from "next/link";
import { Suspense } from "react";
import { EraPicker } from "@/components/era-picker";
import { PageTitle, Skeleton } from "@/components/ui";
import { getClubOptions, getSeasons } from "@/lib/data";
import { getMyEra } from "@/lib/my-era";
import { saveEra } from "./actions";

export const metadata = { title: "Your era" };

export default function EraPage() {
  return (
    <>
      <PageTitle sub="Pick your club and the season you started watching. MyEra shows everything from then to now.">Your era</PageTitle>
      <Suspense fallback={<Skeleton lines={4} />}>
        <Picker />
      </Suspense>
    </>
  );
}

async function Picker() {
  const saved = await getMyEra();
  const [clubs, seasons] = await Promise.all([getClubOptions(), getSeasons()]);
  const savedClub = saved && clubs.find((c) => c.slug === saved.club);
  return (
    <div className="space-y-6">
      {saved && savedClub && (
        <p className="text-sm">
          Saved:{" "}
          <Link href={`/era/${saved.club}/${saved.from}`} className="font-semibold hover:underline">
            {savedClub.name} since {saved.from} →
          </Link>
        </p>
      )}
      <EraPicker clubs={clubs} seasons={seasons.map((s) => s.label).reverse()} initial={saved} action={saveEra} />
      {saved?.account ? (
        <p className="text-xs text-foreground/50">Saved to your account. Changing your club also changes the site&apos;s colours.</p>
      ) : (
        <p className="text-xs text-foreground/50">
          Your choice is remembered on this device (a cookie).{" "}
          <Link href="/sign-up" className="underline hover:text-foreground">
            Create an account
          </Link>{" "}
          to keep it everywhere and see the site in your club&apos;s colours.
        </p>
      )}
    </div>
  );
}
