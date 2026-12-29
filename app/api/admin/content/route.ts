import { NextResponse } from "next/server";
import { adminEmails, currentSession, loggedInRecently, RECENT_LOGIN_MINUTES, sameOrigin } from "@/lib/auth";
import { getContent, saveContent } from "@/lib/storage";
import { sanitizeContent } from "@/lib/content";
import { bankChanged, sanitizeBank, type BankSettings } from "@/lib/donation-settings";
import { sendMail } from "@/lib/email";
import { siteUrl } from "@/lib/stripe";

export const runtime = "nodejs";

export async function PUT(req: Request) {
  if (!sameOrigin(req)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const session = await currentSession();
  const admin = session?.email;
  if (!session || !admin) return NextResponse.json({ error: "Your session has expired. Please log in again." }, { status: 401 });

  let input: unknown;
  try {
    input = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid data." }, { status: 400 });
  }

  const previous = await getContent();
  const next = sanitizeContent(input, previous);
  next.updatedAt = new Date().toISOString();
  next.updatedBy = admin;

  // ── Bank details: extra checks, because they decide where donors send money ──
  const bankInput = (input as { bank?: unknown } | null)?.bank;
  let bankWasChanged = false;
  if (bankInput !== undefined) {
    const checked = sanitizeBank(bankInput, previous.bank);
    if (!checked.ok) return NextResponse.json({ error: checked.error }, { status: 400 });
    if (bankChanged(previous.bank, checked.bank)) {
      if (!loggedInRecently(session)) {
        return NextResponse.json(
          {
            error: `For security, bank details can only be changed within ${RECENT_LOGIN_MINUTES} minutes of logging in. Please log in again, then make the change.`,
          },
          { status: 403 },
        );
      }
      next.bank = { ...checked.bank, updatedAt: next.updatedAt, updatedBy: admin };
      bankWasChanged = true;
    }
  }

  try {
    await saveContent(next);
  } catch (err: any) {
    console.error("Save failed:", err?.message ?? err);
    const msg = String(err?.message ?? "").startsWith("No Railway Volume") ? err.message : "Saving failed. Please try again.";
    return NextResponse.json({ error: msg }, { status: 500 });
  }

  // Every admin is told about a bank change. If the alert can't be sent,
  // the change is undone, so bank details never change without a warning.
  if (bankWasChanged) {
    try {
      await sendMail({
        to: adminEmails(),
        subject: `Bank details were changed on the ${next.centreName} website`,
        text: bankAlert(previous.bank, next.bank, admin, siteUrl(req)),
      });
    } catch (err: any) {
      console.error("Bank details alert failed, undoing the change:", err?.message ?? err);
      next.bank = previous.bank;
      await saveContent(next).catch(() => {});
      return NextResponse.json(
        {
          error:
            "The bank details were not changed, because the alert email to the other admins couldn't be sent. Your other changes were saved. Please try again later.",
          content: next,
        },
        { status: 502 },
      );
    }
  }

  // Alert every admin when the Gift Aid setting changes.
  if (previous.donations.giftAidEnabled !== next.donations.giftAidEnabled) {
    const state = next.donations.giftAidEnabled ? "switched ON" : "switched OFF";
    const when = new Date().toLocaleString("en-GB", { timeZone: "Europe/London" });
    try {
      await sendMail({
        to: adminEmails(),
        subject: `Gift Aid was ${state} on the ${next.centreName} website`,
        text: `Gift Aid on the donation form was ${state} by ${admin} at ${when} (UK time).\n\nIf this wasn't expected, log in at ${siteUrl(req)}/admin and check the Donations tab.\n`,
      });
    } catch (err: any) {
      console.error("Gift Aid alert failed:", err?.message ?? err);
    }
  }

  // Alert every admin when the second Stripe account is switched on or off.
  if (previous.donations.secondAccountEnabled !== next.donations.secondAccountEnabled) {
    const state = next.donations.secondAccountEnabled ? "switched ON" : "switched OFF";
    const when = new Date().toLocaleString("en-GB", { timeZone: "Europe/London" });
    try {
      await sendMail({
        to: adminEmails(),
        subject: `The second Stripe account was ${state} on the ${next.centreName} website`,
        text: `The "Give to" choice for the second Stripe account (${next.donations.secondAccountLabel}) was ${state} on the donation form by ${admin} at ${when} (UK time).\n\nIf this wasn't expected, log in at ${siteUrl(req)}/admin and check the Donations tab.\n`,
      });
    } catch (err: any) {
      console.error("Second account alert failed:", err?.message ?? err);
    }
  }

  return NextResponse.json({ ok: true, content: next });
}

function bankAlert(before: BankSettings, after: BankSettings, admin: string, site: string) {
  const when = new Date().toLocaleString("en-GB", { timeZone: "Europe/London" });
  const row = (label: string, a: string, b: string) =>
    `${label}:\n  before: ${a || "(blank)"}\n  now:    ${b || "(blank)"}${a !== b ? "   <- changed" : ""}`;
  return [
    `The bank transfer details shown to donors were changed by ${admin} at ${when} (UK time).`,
    "",
    row("Shown on the website", before.show ? "yes" : "no", after.show ? "yes" : "no"),
    row("Account name", before.accountName, after.accountName),
    row("Sort code", before.sortCode, after.sortCode),
    row("Account number", before.accountNumber, after.accountNumber),
    row("Reference", before.reference, after.reference),
    "",
    `If you didn't expect this, log in at ${site}/admin straight away, put the right details back, and remove anyone you don't recognise from ADMIN_EMAILS in Railway.`,
    "",
  ].join("\n");
}
