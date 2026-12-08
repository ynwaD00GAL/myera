import Link from "next/link";
import { Suspense } from "react";
import { ResetPasswordForm } from "@/components/auth-forms";
import { PageTitle, Skeleton } from "@/components/ui";
import { resetPassword } from "../account/actions";

export const metadata = { title: "Choose a new password" };

/**
 * Where the emailed link lands: Better Auth's /api/auth/reset-password/<token> checks the
 * token and redirects here with ?token=… (or ?error=INVALID_TOKEN when it's expired or used).
 */
export default function ResetPasswordPage({ searchParams }: PageProps<"/reset-password">) {
  return (
    <>
      <PageTitle>Choose a new password</PageTitle>
      <Suspense fallback={<Skeleton lines={4} />}>
        <Form searchParams={searchParams} />
      </Suspense>
    </>
  );
}

async function Form({ searchParams }: { searchParams: PageProps<"/reset-password">["searchParams"] }) {
  const { token, error } = await searchParams;
  if (typeof token !== "string" || !token || error) {
    return (
      <div className="grid max-w-md gap-4 text-sm">
        <p>This reset link has expired or was already used. Links work once, for an hour.</p>
        <Link href="/forgot-password" className="font-semibold hover:underline">
          Ask for a new link →
        </Link>
      </div>
    );
  }
  return <ResetPasswordForm action={resetPassword} token={token} />;
}
