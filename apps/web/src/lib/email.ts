/**
 * Outgoing email through Resend's HTTP API (https://resend.com/docs/api-reference/emails/send-email).
 * Needs RESEND_API_KEY. EMAIL_FROM must be an address on a domain verified in Resend;
 * until there is one, Resend's test sender only delivers to the Resend account's own address.
 */
export interface Email {
  to: string;
  subject: string;
  text: string;
  html: string;
}

const DEFAULT_FROM = "MyEra <onboarding@resend.dev>";

/** True when emails can actually be sent. */
export function emailEnabled(): boolean {
  return !!process.env.RESEND_API_KEY;
}

export async function sendEmail(email: Email): Promise<void> {
  const key = process.env.RESEND_API_KEY;
  if (!key) throw new Error("RESEND_API_KEY is not set");
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
    body: JSON.stringify({
      from: process.env.EMAIL_FROM || DEFAULT_FROM,
      to: [email.to],
      subject: email.subject,
      text: email.text,
      html: email.html,
    }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error(`Resend refused the email (${res.status}): ${(await res.text()).slice(0, 300)}`);
}

const escapeHtml = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/** The password reset email: the link is valid for an hour and works once. */
export function resetPasswordEmail(to: string, name: string, url: string): Email {
  const hi = name ? `Hi ${name},` : "Hi,";
  return {
    to,
    subject: "Reset your MyEra password",
    text: `${hi}\n\nSomeone (hopefully you) asked to reset the password for your MyEra account. Open this link to choose a new one:\n\n${url}\n\nThe link works once and expires in an hour. If you didn't ask for this, ignore this email; your password stays the same.\n`,
    html: `<div style="font-family:system-ui,sans-serif;font-size:15px;line-height:1.5;color:#171717;max-width:480px">
<p>${escapeHtml(hi)}</p>
<p>Someone (hopefully you) asked to reset the password for your MyEra account.</p>
<p><a href="${escapeHtml(url)}" style="display:inline-block;background:#171717;color:#ffffff;padding:10px 18px;border-radius:6px;text-decoration:none;font-weight:600">Choose a new password</a></p>
<p style="color:#666;font-size:13px">The link works once and expires in an hour. If you didn't ask for this, ignore this email; your password stays the same.</p>
</div>`,
  };
}
