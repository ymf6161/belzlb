"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { DONATION_RULES } from "@/config/site";
import type { PaymentSettings } from "@/lib/donation-settings";
import { formatDay, monthlySchedule, money, ordinal, type Method } from "@/lib/donation";
import { PaymentStep } from "@/components/PaymentStep";

type Freq = "monthly" | "once";
/** "ongoing", "custom", or a number of months as text. */
type Duration = string;

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function DonateForm({
  giftAidEnabled,
  publishableKey,
  accounts,
  rules,
}: {
  giftAidEnabled: boolean;
  publishableKey: string;
  /** Labels for the main and second Stripe accounts, or null to hide the choice. */
  accounts: { main: string; second: string } | null;
  rules: PaymentSettings;
}) {
  const [account, setAccount] = useState<1 | 2>(1);
  /** The publishable key of the account the payment form was opened for. */
  const [payKey, setPayKey] = useState(publishableKey);
  const startFreq: Freq = rules.offerMonthly && (rules.defaultFreq === "monthly" || !rules.offerOneOff) ? "monthly" : "once";
  const [freq, setFreq] = useState<Freq>(startFreq);
  const [preset, setPreset] = useState<number>(startFreq === "monthly" ? rules.defaultMonthly : rules.defaultOneOff);
  const [custom, setCustom] = useState("");
  const [method, setMethod] = useState<Method>(
    rules.allowDirectDebit && (rules.defaultMethod === "dd" || !rules.allowCardMonthly) ? "dd" : "card",
  );
  const [day, setDay] = useState(1);
  const durationChoices: Duration[] = [
    ...(rules.allowOngoing ? ["ongoing"] : []),
    ...rules.durationOptions.map(String),
    ...(rules.allowCustomMonths ? ["custom"] : []),
  ];
  const [duration, setDuration] = useState<Duration>(durationChoices[0] ?? "ongoing");
  const [months, setMonths] = useState("");
  const [giftAid, setGiftAid] = useState(false);
  const [gaName, setGaName] = useState("");
  const [gaAddress, setGaAddress] = useState("");
  const [gaPostcode, setGaPostcode] = useState("");
  const [email, setEmail] = useState("");
  const [emailTouched, setEmailTouched] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  /** Set once the payment form is ready: the card then shows the payment step. */
  const [clientSecret, setClientSecret] = useState<string | null>(null);
  const [serverError, setServerError] = useState("");

  const monthly = freq === "monthly";
  const payMethod: Method = monthly ? method : "card";
  const presets = monthly ? rules.monthlyPresets : rules.oneOffPresets;

  const amount = custom !== "" ? Number(custom) : preset;
  const amountOk =
    Number.isFinite(amount) && amount >= rules.minAmount && amount <= rules.maxAmount;

  const nMonths =
    duration === "ongoing" ? null : duration === "custom" ? parseInt(months, 10) : parseInt(duration, 10);
  const monthsOk =
    duration !== "custom" ||
    (Number.isInteger(nMonths) && nMonths! >= rules.minMonths && nMonths! <= rules.maxMonths);

  const schedule = useMemo(
    () => monthlySchedule(day, payMethod, monthsOk ? nMonths : null),
    [day, payMethod, nMonths, monthsOk],
  );

  const showGiftAid = giftAidEnabled;
  const claimingGiftAid = showGiftAid && giftAid;
  const gaMissing = claimingGiftAid && (!gaName.trim() || !gaAddress.trim() || !gaPostcode.trim());
  const emailOk = EMAIL_RE.test(email.trim());

  let error = "";
  if (custom !== "" && !amountOk)
    error = `Please enter an amount between £${rules.minAmount} and £${rules.maxAmount.toLocaleString("en-GB")}.`;
  else if (monthly && !monthsOk)
    error = `Enter a number of months between ${rules.minMonths} and ${rules.maxMonths}.`;
  else if (gaMissing) error = "Add your full name, home address and postcode so we can claim Gift Aid.";
  else if (emailTouched && !emailOk) error = "Please enter a valid email address.";
  const blocked = !amountOk || (monthly && !monthsOk) || gaMissing || !emailOk || submitting;

  const amtText = amountOk ? money(amount) : "£—";
  const shortAmt = amountOk ? `£${amount % 1 ? amount.toFixed(2) : amount.toFixed(0)}` : "";

  let summaryHead: string;
  let summaryDetail: string;
  if (monthly) {
    summaryHead = `${amtText} every month`;
    const how = payMethod === "dd" ? "by Direct Debit" : "by card";
    const length =
      nMonths && monthsOk && schedule.lastLeave
        ? `${nMonths} payments, the last on ${formatDay(schedule.lastLeave)}.`
        : "Continues until you cancel.";
    summaryDetail = `Paid ${how} on the ${ordinal(day)}, starting ${formatDay(schedule.firstLeave)}. ${length}`;
  } else {
    summaryHead = `${amtText} one-off gift`;
    summaryDetail = "Paid by card, Apple Pay or Google Pay, taken today.";
  }
  if (claimingGiftAid && amountOk) {
    summaryDetail += ` Plus ${money(amount * 0.25)} Gift Aid${monthly ? " each month" : ""} from HMRC.`;
  }

  const ctaLabel = submitting
    ? "Loading secure payment…"
    : shortAmt
      ? `Continue with ${shortAmt}${monthly ? " a month" : ""}`
      : "Continue to payment";
  const payLabel = !monthly
    ? `Donate ${amtText}`
    : payMethod === "dd"
      ? "Confirm Direct Debit"
      : `Start my ${amtText} monthly gift`;

  function switchFreq(f: Freq) {
    setFreq(f);
    setCustom("");
    setPreset(f === "monthly" ? rules.defaultMonthly : rules.defaultOneOff);
    setServerError("");
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setEmailTouched(true);
    if (blocked) return;
    if (!publishableKey) {
      setServerError("Online donations aren't set up yet. Please use the bank transfer details below.");
      return;
    }
    setSubmitting(true);
    setServerError("");
    try {
      const res = await fetch("/api/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          freq,
          amount,
          method: payMethod,
          day,
          months: monthly ? nMonths : null,
          email: email.trim(),
          account: accounts ? account : 1,
          giftAid: claimingGiftAid
            ? { name: gaName.trim(), address: gaAddress.trim(), postcode: gaPostcode.trim() }
            : null,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.clientSecret) throw new Error(data.error || "Something went wrong. Please try again.");
      setPayKey(data.publishableKey || publishableKey);
      setClientSecret(data.clientSecret);
    } catch (err: any) {
      setServerError(err.message || "Something went wrong. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  // Keep the card in view when it switches between the gift and payment steps.
  // Skipped on page load, so visitors start at the top of the page.
  const shownStep = useRef(clientSecret);
  useEffect(() => {
    if (shownStep.current === clientSecret) return;
    shownStep.current = clientSecret;
    const card = document.getElementById("donate-card");
    if (!card) return;
    const top = card.getBoundingClientRect().top;
    if (top < 0 || top > window.innerHeight * 0.4) {
      const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      card.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
    }
  }, [clientSecret]);

  if (clientSecret) {
    return (
      <div className="card" id="donate-card">
        <PaymentStep
          key={clientSecret}
          clientSecret={clientSecret}
          publishableKey={payKey}
          summaryHead={summaryHead}
          summaryDetail={summaryDetail}
          ctaLabel={payLabel}
          onBack={() => setClientSecret(null)}
        />
      </div>
    );
  }

  const both = rules.offerMonthly && rules.offerOneOff;
  const bothMethods = rules.allowDirectDebit && rules.allowCardMonthly;

  return (
    <form className="card compact rv" id="donate-card" onSubmit={submit} noValidate>
      <div className="card-stack">
        {accounts && (
          <fieldset>
            <legend className="legend">Give to</legend>
            <div className="seg small" role="group" aria-label="Give to">
              <span className={`seg-slider ${account === 1 ? "" : "right"}`} aria-hidden="true" />
              <button type="button" aria-pressed={account === 1} onClick={() => { setAccount(1); setServerError(""); }}>
                {accounts.main}
              </button>
              <button type="button" aria-pressed={account === 2} onClick={() => { setAccount(2); setServerError(""); }}>
                {accounts.second}
              </button>
            </div>
          </fieldset>
        )}

        {both && (
          <div className="seg" role="group" aria-label="How often">
            <span className={`seg-slider ${monthly ? "" : "right"}`} aria-hidden="true" />
            <button type="button" aria-pressed={monthly} onClick={() => switchFreq("monthly")}>Monthly</button>
            <button type="button" aria-pressed={!monthly} onClick={() => switchFreq("once")}>One-off</button>
          </div>
        )}

        <fieldset>
          <legend className="legend">{monthly ? "Monthly amount" : "One-off amount"}</legend>
          <div className="presets" style={{ ["--cols" as string]: presets.length + 1 }}>
            {presets.map((v) => (
              <button
                key={v}
                type="button"
                className="opt"
                aria-pressed={custom === "" && preset === v}
                onClick={() => { setPreset(v); setCustom(""); }}
              >
                £{v}
              </button>
            ))}
            <label className={`opt other-opt ${custom !== "" ? "on" : ""}`}>
              <span aria-hidden="true">£</span>
              <input
                id="custom-amount"
                type="number"
                inputMode="decimal"
                aria-label="Other amount in pounds"
                min={rules.minAmount}
                max={rules.maxAmount}
                step="0.01"
                placeholder="Other"
                value={custom}
                onChange={(e) => setCustom(e.target.value)}
              />
            </label>
          </div>
        </fieldset>

        {monthly ? (
          <div className="card-stack fade">
            {bothMethods && (
              <fieldset>
                <legend className="legend">Pay by</legend>
                <div className="seg small" role="group" aria-label="Pay by">
                  <span className={`seg-slider ${method === "dd" ? "" : "right"}`} aria-hidden="true" />
                  <button type="button" aria-pressed={method === "dd"} onClick={() => setMethod("dd")}>Direct Debit</button>
                  <button type="button" aria-pressed={method === "card"} onClick={() => setMethod("card")}>Card</button>
                </div>
                <p className="help">
                  {method === "dd"
                    ? `From your bank account. Lowest fees, so more reaches us. A new Direct Debit takes about ${DONATION_RULES.ddEarliestDays} days to start.`
                    : "Debit or credit card, charged each month."}
                </p>
              </fieldset>
            )}

            <div className="pair">
              <div>
                <label className="legend" htmlFor="collect-day">Collection day</label>
                <select
                  id="collect-day"
                  className="pill-select"
                  value={day}
                  onChange={(e) => setDay(Number(e.target.value))}
                >
                  {Array.from({ length: 28 }, (_, i) => i + 1).map((d) => (
                    <option key={d} value={d}>The {ordinal(d)} of the month</option>
                  ))}
                </select>
              </div>
              {durationChoices.length > 1 ? (
                <div>
                  <label className="legend" htmlFor="duration">For how long</label>
                  <select
                    id="duration"
                    className="pill-select"
                    value={duration}
                    onChange={(e) => setDuration(e.target.value)}
                  >
                    {durationChoices.map((d) => (
                      <option key={d} value={d}>
                        {d === "ongoing" ? "Until I cancel" : d === "custom" ? "Another number of months" : `${d} months`}
                      </option>
                    ))}
                  </select>
                </div>
              ) : (
                <div>
                  <span className="legend">For how long</span>
                  <p className="help" style={{ margin: 0, paddingTop: 12 }}>
                    {duration === "ongoing" ? "Until you cancel" : duration === "custom" ? "" : `${duration} months`}
                  </p>
                </div>
              )}
            </div>
            {duration === "custom" && (
              <div className="inline-field fade" style={{ marginTop: -6 }}>
                <label htmlFor="custom-months">Number of months ({rules.minMonths}–{rules.maxMonths})</label>
                <input
                  id="custom-months"
                  className="pill-input"
                  type="number"
                  min={rules.minMonths}
                  max={rules.maxMonths}
                  step="1"
                  placeholder="18"
                  value={months}
                  onChange={(e) => setMonths(e.target.value)}
                />
              </div>
            )}
          </div>
        ) : (
          <p className="note fade">Paid by card, Apple Pay or Google Pay and taken straight away.</p>
        )}

        {showGiftAid && (
          <div className={`giftaid ${giftAid ? "on" : ""}`}>
            <label>
              <input type="checkbox" checked={giftAid} onChange={(e) => setGiftAid(e.target.checked)} />
              <span>
                <span className="t">
                  Add <span className="serif">{amountOk ? money(amount * 0.25) : "25%"}</span> with Gift Aid
                </span>
                <span className="d">
                  I am a UK taxpayer and understand that if I pay less Income Tax and/or Capital Gains Tax than the
                  amount of Gift Aid claimed on all my donations in that tax year, it is my responsibility to pay any
                  difference.
                </span>
              </span>
            </label>
            {giftAid && (
              <div className="fields fade">
                <div className="field full">
                  <label htmlFor="ga-name">Full name</label>
                  <input id="ga-name" className="text-input" autoComplete="name" maxLength={120} value={gaName} onChange={(e) => setGaName(e.target.value)} />
                </div>
                <div className="field">
                  <label htmlFor="ga-address">Home address</label>
                  <input id="ga-address" className="text-input" autoComplete="street-address" maxLength={200} value={gaAddress} onChange={(e) => setGaAddress(e.target.value)} />
                </div>
                <div className="field">
                  <label htmlFor="ga-postcode">Postcode</label>
                  <input id="ga-postcode" className="text-input" autoComplete="postal-code" maxLength={10} value={gaPostcode} onChange={(e) => setGaPostcode(e.target.value)} />
                </div>
              </div>
            )}
          </div>
        )}

        <div className="field">
          <label className="legend" htmlFor="donor-email" style={{ marginBottom: 0 }}>
            Your email
          </label>
          <input
            id="donor-email"
            type="email"
            className="text-input"
            autoComplete="email"
            inputMode="email"
            maxLength={200}
            placeholder={monthly && payMethod === "dd" ? "For your Direct Debit confirmation" : "For your receipt"}
            value={email}
            aria-invalid={emailTouched && !emailOk}
            onChange={(e) => setEmail(e.target.value)}
            onBlur={() => setEmailTouched(true)}
          />
        </div>

        <div className="summary">
          <p><strong>{summaryHead}.</strong> {summaryDetail}</p>
          {(error || serverError) && (
            <p role="alert" className="error fade">{serverError || error}</p>
          )}
          <button type="submit" className="cta" disabled={blocked}>
            <span>{ctaLabel}</span>
            <span className="ba" aria-hidden="true">→</span>
          </button>
          <p className="secure">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><rect x="4" y="10" width="16" height="11" rx="2" /><path d="M8 10V7a4 4 0 0 1 8 0v3" /></svg>
            Next, enter your payment details securely on this page.
          </p>
        </div>
      </div>
    </form>
  );
}
