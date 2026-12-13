import { redirect } from "next/navigation";
import { currentSession, RECENT_LOGIN_MINUTES } from "@/lib/auth";
import { getContent } from "@/lib/storage";
import { Editor, type StripeStatus } from "./Editor";

export const dynamic = "force-dynamic";

/** What the admin panel may show about the Stripe connection: never the keys themselves. */
function stripeStatus(): StripeStatus {
  const sk = process.env.STRIPE_SECRET_KEY ?? "";
  const pk = process.env.STRIPE_PUBLISHABLE_KEY ?? "";
  const mode = (k: string) => (/_live_/.test(k) ? "live" : /_test_/.test(k) ? "test" : k ? "unknown" : "missing");
  return {
    secretKey: mode(sk),
    publishableKey: mode(pk),
    webhook: Boolean(process.env.STRIPE_WEBHOOK_SECRET),
    portal: Boolean(process.env.STRIPE_PORTAL_LOGIN_URL),
  };
}

export default async function AdminPage() {
  const session = await currentSession();
  if (!session) redirect("/admin/login");
  const content = await getContent();
  return (
    <Editor
      initial={content}
      admin={session.email}
      stripe={stripeStatus()}
      bankEditableUntil={session.loggedInAt + RECENT_LOGIN_MINUTES * 60_000}
    />
  );
}
