import { cookies } from "next/headers";
import { getFollow, type Era } from "./account";
import { getSessionUser } from "./auth";
import { ERA_COOKIE, parseEraCookie } from "./era-cookie";

/**
 * The visitor's era: the signed-in user's saved club and start season, or for a visitor
 * without an account, the choice kept in the era cookie. Reads the request, so call it
 * inside <Suspense>.
 */
export async function getMyEra(): Promise<(Era & { account: boolean }) | null> {
  const user = await getSessionUser();
  if (user) {
    const follow = await getFollow(user.id);
    return follow && { ...follow, account: true };
  }
  const saved = parseEraCookie((await cookies()).get(ERA_COOKIE)?.value);
  return saved && { ...saved, account: false };
}
