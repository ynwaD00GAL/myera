import { ForgotPasswordForm } from "@/components/auth-forms";
import { PageTitle } from "@/components/ui";
import { requestPasswordReset } from "../account/actions";

export const metadata = { title: "Reset your password" };

export default function ForgotPasswordPage() {
  return (
    <>
      <PageTitle sub="Enter the email address you signed up with and we'll send you a link to choose a new password.">
        Reset your password
      </PageTitle>
      <ForgotPasswordForm action={requestPasswordReset} />
    </>
  );
}
