"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import type { FormState } from "@/app/account/actions";
import type { ClubOption } from "@/lib/data";
import { buttonClass, ClubSeasonFields, inputClass } from "./era-picker";

type Action = (state: FormState, form: FormData) => Promise<FormState>;

function ErrorNote({ state }: { state: FormState }) {
  return state.error ? (
    <p role="alert" className="rounded-md border border-red-600/30 bg-red-600/10 px-3 py-2 text-sm text-red-700 dark:text-red-300">
      {state.error}
    </p>
  ) : null;
}

function DoneNote({ children }: { children: React.ReactNode }) {
  return (
    <p role="status" className="rounded-md border border-green-700/30 bg-green-700/10 px-3 py-2 text-sm text-green-800 dark:text-green-300">
      {children}
    </p>
  );
}

function Field({ label, hint, ...input }: { label: string; hint?: string } & React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <label className="grid gap-1.5">
      <span className="text-sm font-medium">{label}</span>
      <input {...input} className={inputClass} />
      {hint && <span className="text-xs text-foreground/50">{hint}</span>}
    </label>
  );
}

/** Account details, then the club and start season: an account always starts with an era. */
export function SignUpForm({
  action,
  clubs,
  seasons,
  initial,
}: {
  action: Action;
  clubs: ClubOption[];
  seasons: string[];
  initial?: { club: string; from: string } | null;
}) {
  const [state, formAction, pending] = useActionState(action, {});
  const v = state.values ?? {};
  const [club, setClub] = useState(v.club ?? initial?.club ?? "");
  return (
    <form action={formAction} className="grid max-w-md gap-4">
      <ErrorNote state={state} />
      <Field label="Name" name="name" autoComplete="name" required defaultValue={v.name} />
      <Field label="Email" name="email" type="email" autoComplete="email" required defaultValue={v.email} />
      <Field label="Password" name="password" type="password" autoComplete="new-password" required minLength={8} hint="At least 8 characters." />
      <fieldset className="mt-2 grid gap-4 border-t border-foreground/10 pt-4">
        <legend className="pr-2 text-sm text-foreground/60">Your era: the site takes on your club&apos;s colours</legend>
        <ClubSeasonFields
          clubs={clubs}
          seasons={seasons}
          initial={{ club: v.club ?? initial?.club, from: v.from ?? initial?.from }}
          onClubChange={setClub}
        />
      </fieldset>
      <button type="submit" disabled={pending || !club} className={buttonClass}>
        {pending ? "Creating your account…" : "Create account"}
      </button>
      <p className="text-sm text-foreground/60">
        Already have an account?{" "}
        <Link href="/sign-in" className="font-semibold text-foreground hover:underline">
          Sign in
        </Link>
      </p>
    </form>
  );
}

export function SignInForm({ action, next, notice }: { action: Action; next?: string; notice?: string }) {
  const [state, formAction, pending] = useActionState(action, {});
  const v = state.values ?? {};
  return (
    <form action={formAction} className="grid max-w-md gap-4">
      {notice && !state.error && <DoneNote>{notice}</DoneNote>}
      <ErrorNote state={state} />
      <input type="hidden" name="next" value={v.next ?? next ?? ""} />
      <Field label="Email" name="email" type="email" autoComplete="email" required defaultValue={v.email} />
      <Field label="Password" name="password" type="password" autoComplete="current-password" required />
      <div className="flex items-center justify-between gap-4">
        <button type="submit" disabled={pending} className={buttonClass}>
          {pending ? "Signing in…" : "Sign in"}
        </button>
        <Link href="/forgot-password" className="text-sm text-foreground/60 hover:text-foreground hover:underline">
          Forgot password?
        </Link>
      </div>
      <p className="text-sm text-foreground/60">
        New here?{" "}
        <Link href="/sign-up" className="font-semibold text-foreground hover:underline">
          Create an account
        </Link>
      </p>
    </form>
  );
}

/** Pick or change the signed-in user's club and start season. */
export function AccountEraForm({
  action,
  clubs,
  seasons,
  initial,
  submitLabel,
}: {
  action: Action;
  clubs: ClubOption[];
  seasons: string[];
  initial?: { club: string; from: string } | null;
  submitLabel: string;
}) {
  const [state, formAction, pending] = useActionState(action, {});
  const [club, setClub] = useState(initial?.club ?? "");
  return (
    <form action={formAction} className="grid max-w-md gap-4">
      <ErrorNote state={state} />
      <ClubSeasonFields clubs={clubs} seasons={seasons} initial={state.values ?? initial} onClubChange={setClub} />
      <button type="submit" disabled={pending || !club} className={buttonClass}>
        {submitLabel}
      </button>
    </form>
  );
}

/** Ask for a password reset link by email. */
export function ForgotPasswordForm({ action }: { action: Action }) {
  const [state, formAction, pending] = useActionState(action, {});
  if (state.done) {
    return (
      <div className="grid max-w-md gap-4">
        <DoneNote>{state.done}</DoneNote>
        <Link href="/sign-in" className="text-sm font-semibold hover:underline">
          Back to sign in
        </Link>
      </div>
    );
  }
  return (
    <form action={formAction} className="grid max-w-md gap-4">
      <ErrorNote state={state} />
      <Field label="Email" name="email" type="email" autoComplete="email" required defaultValue={state.values?.email} />
      <button type="submit" disabled={pending} className={buttonClass}>
        {pending ? "Sending…" : "Email me a reset link"}
      </button>
      <p className="text-sm text-foreground/60">
        Remembered it?{" "}
        <Link href="/sign-in" className="font-semibold text-foreground hover:underline">
          Sign in
        </Link>
      </p>
    </form>
  );
}

/** Choose a new password, with the token from the emailed link. */
export function ResetPasswordForm({ action, token }: { action: Action; token: string }) {
  const [state, formAction, pending] = useActionState(action, {});
  return (
    <form action={formAction} className="grid max-w-md gap-4">
      <ErrorNote state={state} />
      <input type="hidden" name="token" value={token} />
      <Field label="New password" name="password" type="password" autoComplete="new-password" required minLength={8} hint="At least 8 characters." />
      <Field label="New password again" name="confirm" type="password" autoComplete="new-password" required minLength={8} />
      <button type="submit" disabled={pending} className={buttonClass}>
        {pending ? "Saving…" : "Save new password"}
      </button>
    </form>
  );
}
