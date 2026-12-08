import { redirect } from "next/navigation";
import { Suspense } from "react";
import { SignInForm } from "@/components/auth-forms";
import { PageTitle, Skeleton } from "@/components/ui";
import { getSessionUser } from "@/lib/auth";
import { signIn } from "../account/actions";

export const metadata = { title: "Sign in" };

export default function SignInPage({ searchParams }: PageProps<"/sign-in">) {
  return (
    <>
      <PageTitle>Sign in</PageTitle>
      <Suspense fallback={<Skeleton lines={4} />}>
        <Form searchParams={searchParams} />
      </Suspense>
    </>
  );
}

async function Form({ searchParams }: { searchParams: PageProps<"/sign-in">["searchParams"] }) {
  if (await getSessionUser()) redirect("/account");
  const { next, reset } = await searchParams;
  return (
    <SignInForm
      action={signIn}
      next={typeof next === "string" ? next : undefined}
      notice={reset ? "Password changed. Sign in with your new password." : undefined}
    />
  );
}
