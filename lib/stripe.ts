import "server-only";
import Stripe from "stripe";

/**
 * 1 = the main Stripe account (STRIPE_* variables).
 * 2 = the optional second account (the same variables ending in _2).
 * Both sets of keys live only in Railway → Variables. Admins can only switch
 * the second account on or off on the donation form, never change its keys.
 */
export type AccountId = 1 | 2;

const clients: Partial<Record<AccountId, Stripe>> = {};

export function stripeEnv(account: AccountId) {
  const v = (name: string) => (process.env[account === 2 ? `${name}_2` : name] ?? "").trim();
  return {
    secretKey: v("STRIPE_SECRET_KEY"),
    publishableKey: v("STRIPE_PUBLISHABLE_KEY"),
    webhookSecret: v("STRIPE_WEBHOOK_SECRET"),
    portalUrl: v("STRIPE_PORTAL_LOGIN_URL"),
  };
}

/** The second account can take donations only once both of its keys are set. */
export function secondAccountReady(): boolean {
  const e = stripeEnv(2);
  return Boolean(e.secretKey && e.publishableKey);
}

export function accountFrom(v: unknown): AccountId {
  return v === 2 || v === "2" ? 2 : 1;
}

export function stripe(account: AccountId = 1): Stripe {
  const key = stripeEnv(account).secretKey;
  if (!key) throw new Error(`${account === 2 ? "STRIPE_SECRET_KEY_2" : "STRIPE_SECRET_KEY"} is not set.`);
  clients[account] ??= new Stripe(key, { appInfo: { name: "community-centre-site" } });
  return clients[account]!;
}

export function siteUrl(req?: Request): string {
  const configured = process.env.SITE_URL?.trim();
  // Ignore a leftover local address (e.g. the example http://localhost:3000)
  // on the live site, so links in emails and from Stripe still work.
  const isLocal = configured ? /^https?:\/\/(localhost|127\.0\.0\.1)(:|\/|$)/i.test(configured) : false;
  if (configured && !(isLocal && process.env.NODE_ENV === "production")) return configured.replace(/\/$/, "");
  // Railway sets this to the service's public address (e.g. xyz.up.railway.app).
  if (process.env.RAILWAY_PUBLIC_DOMAIN) return `https://${process.env.RAILWAY_PUBLIC_DOMAIN}`;
  if (req) {
    // Behind a proxy, use the address the visitor actually used.
    const host = req.headers.get("x-forwarded-host")?.split(",")[0].trim();
    const proto = req.headers.get("x-forwarded-proto")?.split(",")[0].trim() || "https";
    if (host) return `${proto}://${host}`;
    return new URL(req.url).origin;
  }
  return "http://localhost:3000";
}
