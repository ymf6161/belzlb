import { redirect } from "next/navigation";
import { currentSession, RECENT_LOGIN_MINUTES } from "@/lib/auth";
import { getContent } from "@/lib/storage";
import { stripeEnv, type AccountId } from "@/lib/stripe";
import { Editor, type StripeStatus } from "./Editor";

export const dynamic = "force-dynamic";

/** What the admin panel may show about the Stripe connection: never the keys themselves. */
function stripeStatus(account: AccountId): StripeStatus {
  const e = stripeEnv(account);
  const mode = (k: string) => (/_live_/.test(k) ? "live" : /_test_/.test(k) ? "test" : k ? "unknown" : "missing");
  return {
    secretKey: mode(e.secretKey),
    publishableKey: mode(e.publishableKey),
    webhook: Boolean(e.webhookSecret),
    portal: Boolean(e.portalUrl),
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
      stripe={stripeStatus(1)}
      stripe2={stripeStatus(2)}
      bankEditableUntil={session.loggedInAt + RECENT_LOGIN_MINUTES * 60_000}
    />
  );
}
