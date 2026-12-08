import { auth } from "@/lib/auth";

// Better Auth's HTTP endpoints (/api/auth/sign-in/email, /api/auth/get-session, …).
// The site's own forms use Server Actions; these serve future clients such as the iOS app.
export function GET(request: Request) {
  return auth().handler(request);
}

export function POST(request: Request) {
  return auth().handler(request);
}
