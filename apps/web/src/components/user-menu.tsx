import Link from "next/link";
import { getFollow } from "@/lib/account";
import { getSessionUser } from "@/lib/auth";
import { ThemeSync } from "./theme-sync";

const link = "text-header-ink/75 hover:text-header-ink";

/** Header corner: sign-in links, or the signed-in user's name. Reads the session, so render it inside <Suspense>. */
export async function UserMenu() {
  const user = await getSessionUser();
  const era = user ? await getFollow(user.id) : null;
  return (
    <>
      <ThemeSync club={era?.club ?? null} />
      {user ? (
        <span className="flex items-center gap-3">
          {!era && (
            <Link href="/welcome" className={`${link} font-semibold`}>
              Pick your club
            </Link>
          )}
          <Link href="/account" className={`${link} max-w-40 truncate font-semibold`} title={user.email}>
            {user.name}
          </Link>
        </span>
      ) : (
        <span className="flex items-center gap-3">
          <Link href="/sign-in" className={link}>
            Sign in
          </Link>
          <Link href="/sign-up" className="rounded-md bg-club px-3 py-1 font-semibold text-club-ink">
            Sign up
          </Link>
        </span>
      )}
    </>
  );
}
