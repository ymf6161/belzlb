"use client";

/* eslint-disable @next/next/no-img-element */
import { useEffect, useId, useState } from "react";
import type { Activity, Photo, SiteContent, Testimonial } from "@/lib/content";
import { LIMITS, paymentProblems, type PaymentSettings } from "@/lib/donation-settings";

type Tab = "general" | "hero" | "whatson" | "photos" | "quotes" | "visit" | "donations" | "bank";

type KeyMode = "live" | "test" | "unknown" | "missing";
export type StripeStatus = { secretKey: KeyMode; publishableKey: KeyMode; webhook: boolean; portal: boolean };

const TABS: { id: Tab; label: string }[] = [
  { id: "general", label: "General" },
  { id: "hero", label: "Hero & About" },
  { id: "whatson", label: "What’s on" },
  { id: "photos", label: "Photos" },
  { id: "quotes", label: "Testimonials" },
  { id: "visit", label: "Visit & contact" },
  { id: "donations", label: "Donations" },
  { id: "bank", label: "Bank transfer" },
];

const newId = () => Math.random().toString(36).slice(2, 10);

export function Editor({
  initial,
  admin,
  stripe,
  stripe2,
  bankEditableUntil,
}: {
  initial: SiteContent;
  admin: string;
  stripe: StripeStatus;
  stripe2: StripeStatus;
  bankEditableUntil: number;
}) {
  const [c, setC] = useState<SiteContent>(initial);
  const [saved, setSaved] = useState<SiteContent>(initial);
  const [tab, setTab] = useState<Tab>("general");
  const [status, setStatus] = useState<{ kind: "idle" | "saving" | "ok" | "error"; msg?: string }>({ kind: "idle" });
  const dirty = JSON.stringify(c) !== JSON.stringify(saved);
  const problems = paymentProblems(c.payments);
  const bankDirty = JSON.stringify(c.bank) !== JSON.stringify(saved.bank);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, []);
  const bankUnlocked = now < bankEditableUntil;
  const pay = (patch: Partial<PaymentSettings>) => setC((p) => ({ ...p, payments: { ...p.payments, ...patch } }));

  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => {
      if (dirty) e.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const set = <K extends keyof SiteContent>(key: K, value: SiteContent[K]) => setC((p) => ({ ...p, [key]: value }));
  const setIn = <K extends "hero" | "about" | "visit" | "social" | "donations" | "branding" | "bank">(
    key: K,
    field: keyof SiteContent[K],
    value: unknown,
  ) => setC((p) => ({ ...p, [key]: { ...p[key], [field]: value } }));

  async function save() {
    setStatus({ kind: "saving" });
    try {
      const res = await fetch("/api/admin/content", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(c),
      });
      const data = await res.json().catch(() => ({}));
      if (res.status === 401) {
        setStatus({ kind: "error", msg: data.error });
        return;
      }
      if (!res.ok) {
        // The server may have saved everything except the bank details.
        if (data.content) setSaved(data.content);
        throw new Error(data.error || "Saving failed.");
      }
      setC(data.content);
      setSaved(data.content);
      setStatus({ kind: "ok", msg: "Saved. The website is updated." });
    } catch (err: any) {
      setStatus({ kind: "error", msg: err.message });
    }
  }

  return (
    <div className="shell">
      <aside className="side">
        <div className="side-brand">
          <span className="dot" aria-hidden="true" />
          <span>{saved.centreName}</span>
        </div>
        <nav aria-label="Sections" className="tabs">
          {TABS.map((t) => (
            <button key={t.id} type="button" aria-current={tab === t.id ? "page" : undefined} onClick={() => setTab(t.id)}>
              {t.label}
            </button>
          ))}
        </nav>
        <div className="side-foot">
          <a href="/" target="_blank" rel="noopener" className="a-link">View website ↗</a>
          <span className="muted small">Signed in as {admin}</span>
          <form action="/api/admin/logout" method="post">
            <button type="submit" className="a-link">Log out</button>
          </form>
        </div>
      </aside>

      <main className="panel">
        <div className="bar">
          <div>
            <h1>{TABS.find((t) => t.id === tab)?.label}</h1>
            {saved.updatedAt && (
              <p className="muted small">
                Last saved {new Date(saved.updatedAt).toLocaleString("en-GB")} by {saved.updatedBy}
              </p>
            )}
          </div>
          <div className="bar-actions">
            {status.kind !== "idle" && (
              <span className={`status ${status.kind}`} role="status">
                {status.kind === "saving" ? "Saving…" : status.msg}
                {status.kind === "error" && status.msg?.includes("log in") && (
                  <> <a href="/admin/login" className="a-link">Log in</a></>
                )}
              </span>
            )}
            {dirty && status.kind !== "saving" && <span className="status idle">Unsaved changes</span>}
            <button type="button" className="a-btn ghost" disabled={!dirty} onClick={() => { setC(saved); setStatus({ kind: "idle" }); }}>
              Discard
            </button>
            <button
              type="button"
              className="a-btn primary"
              disabled={!dirty || status.kind === "saving" || problems.length > 0}
              title={problems[0]}
              onClick={save}
            >
              Save changes
            </button>
          </div>
        </div>

        <div className="content fade" key={tab}>
          {tab === "general" && (
            <Section title="Centre details">
              <Field label="Centre name" value={c.centreName} onChange={(v) => set("centreName", v)} max={80} />
              <Field label="Area or neighbourhood" value={c.area} onChange={(v) => set("area", v)} max={80} />
              <Field label="Registered charity number" value={c.charityNumber} onChange={(v) => set("charityNumber", v)} max={40} />
              <Field
                label="Opening note"
                hint="The small line above the headline, e.g. “Open Monday to Saturday”."
                value={c.openingNote}
                onChange={(v) => set("openingNote", v)}
                max={80}
              />
              <Field label="Facebook page link" placeholder="https://facebook.com/…" value={c.social.facebook} onChange={(v) => setIn("social", "facebook", v)} max={300} />
              <Field label="Instagram link" placeholder="https://instagram.com/…" value={c.social.instagram} onChange={(v) => setIn("social", "instagram", v)} max={300} />
            </Section>
          )}
          {tab === "general" && (
            <Section title="Logo & favicon">
              <ImageField
                label="Logo"
                value={c.branding.logo}
                onChange={(v) => setIn("branding", "logo", v)}
                hint="Shown at the top of every page. PNG with a transparent background or SVG works best, under 4 MB."
                accept="image/png,image/svg+xml,image/webp,image/jpeg"
                fit="contain"
              />
              {c.branding.logo && (
                <label className="check">
                  <input
                    type="checkbox"
                    checked={c.branding.logoIncludesName}
                    onChange={(e) => setIn("branding", "logoIncludesName", e.target.checked)}
                  />
                  <span>My logo already includes the centre’s name (hide the name next to it)</span>
                </label>
              )}
              <ImageField
                label="Favicon (browser tab icon)"
                value={c.branding.favicon}
                onChange={(v) => setIn("branding", "favicon", v)}
                hint="A small square icon. Use a square PNG of at least 512 × 512 pixels, or an ICO or SVG file."
                accept="image/png,image/svg+xml,image/x-icon,image/vnd.microsoft.icon,.ico"
                fit="contain"
              />
            </Section>
          )}

          {tab === "hero" && (
            <>
              <Section title="Top of the page" hint="Put *asterisks* around words to show them in the elegant italic.">
                <Field label="Headline" value={c.hero.headline} onChange={(v) => setIn("hero", "headline", v)} max={140} />
                <Field label="Introduction" value={c.hero.intro} onChange={(v) => setIn("hero", "intro", v)} max={400} multiline />
                <ImageField label="Main photo" value={c.hero.image} onChange={(v) => setIn("hero", "image", v)} />
                <Field label="Photo description (for screen readers)" value={c.hero.imageAlt} onChange={(v) => setIn("hero", "imageAlt", v)} max={200} />
              </Section>
              <Section title="About us">
                <Field label="Headline" value={c.about.headline} onChange={(v) => setIn("about", "headline", v)} max={220} multiline />
                <Field label="First paragraph" value={c.about.body1} onChange={(v) => setIn("about", "body1", v)} max={1200} multiline />
                <Field label="Second paragraph" value={c.about.body2} onChange={(v) => setIn("about", "body2", v)} max={1200} multiline />
                <ImageField label="Photo" value={c.about.image} onChange={(v) => setIn("about", "image", v)} />
                <Field label="Photo description" value={c.about.imageAlt} onChange={(v) => setIn("about", "imageAlt", v)} max={200} />
              </Section>
            </>
          )}

          {tab === "whatson" && (
            <ListEditor<Activity>
              items={c.whatsOn}
              onChange={(v) => set("whatsOn", v)}
              addLabel="Add an activity"
              max={30}
              blank={() => ({ id: newId(), day: "", title: "", description: "", time: "" })}
              title={(a) => a.title || "New activity"}
              render={(a, update) => (
                <div className="grid2">
                  <Field label="Day" placeholder="e.g. Monday, or 1st Saturday" value={a.day} onChange={(v) => update({ day: v })} max={30} />
                  <Field label="Time" placeholder="e.g. 10:00–11:30" value={a.time} onChange={(v) => update({ time: v })} max={40} />
                  <div className="span2"><Field label="Activity name" value={a.title} onChange={(v) => update({ title: v })} max={80} /></div>
                  <div className="span2"><Field label="Short description" value={a.description} onChange={(v) => update({ description: v })} max={240} multiline /></div>
                </div>
              )}
            />
          )}

          {tab === "photos" && (
            <>
              <p className="muted">These appear in the “Life at the centre” gallery. The first photo is shown larger.</p>
              <ListEditor<Photo>
                items={c.gallery}
                onChange={(v) => set("gallery", v)}
                addLabel="Add a photo"
                max={24}
                blank={() => ({ id: newId(), src: "", alt: "" })}
                title={(p, i) => p.alt || `Photo ${i + 1}`}
                render={(p, update) => (
                  <>
                    <ImageField label="Image" value={p.src} onChange={(v) => update({ src: v })} />
                    <Field label="Description (for screen readers)" value={p.alt} onChange={(v) => update({ alt: v })} max={200} />
                  </>
                )}
              />
              {c.gallery.some((p) => !p.src) && (
                <p className="muted small">Photos without an uploaded image are left out when you save.</p>
              )}
            </>
          )}

          {tab === "quotes" && (
            <ListEditor<Testimonial>
              items={c.testimonials}
              onChange={(v) => set("testimonials", v)}
              addLabel="Add a testimonial"
              max={12}
              blank={() => ({ id: newId(), quote: "", name: "", role: "" })}
              title={(t) => t.name || "New testimonial"}
              render={(t, update) => (
                <div className="grid2">
                  <div className="span2"><Field label="Quote" value={t.quote} onChange={(v) => update({ quote: v })} max={400} multiline /></div>
                  <Field label="Name" placeholder="First name is fine" value={t.name} onChange={(v) => update({ name: v })} max={60} />
                  <Field label="Who they are" placeholder="e.g. Lunch club regular" value={t.role} onChange={(v) => update({ role: v })} max={80} />
                </div>
              )}
            />
          )}

          {tab === "visit" && (
            <Section title="Visit & contact">
              <Field label="Address" value={c.visit.address} onChange={(v) => setIn("visit", "address", v)} max={300} multiline />
              <div className="grid2">
                <Field label="Phone" value={c.visit.phone} onChange={(v) => setIn("visit", "phone", v)} max={40} />
                <Field label="Email" value={c.visit.email} onChange={(v) => setIn("visit", "email", v)} max={120} />
              </div>
              <Field label="Opening hours" hint="One line per day or group of days." value={c.visit.hours} onChange={(v) => setIn("visit", "hours", v)} max={400} multiline />
              <Field label="Access information" value={c.visit.access} onChange={(v) => setIn("visit", "access", v)} max={400} multiline />
              <Field
                label="Google Maps embed link"
                hint="In Google Maps: Share → Embed a map → copy the link inside src=&quot;…&quot;. It starts with https://www.google.com/maps/embed"
                placeholder="https://www.google.com/maps/embed?pb=…"
                value={c.visit.mapEmbedUrl}
                onChange={(v) => setIn("visit", "mapEmbedUrl", v)}
                max={2000}
              />
            </Section>
          )}

          {tab === "donations" && (
            <>
              {problems.length > 0 && (
                <div className="a-section problems" role="alert">
                  <strong>Fix these before saving:</strong>
                  <ul>{problems.map((p) => <li key={p}>{p}</li>)}</ul>
                </div>
              )}

              <Section title="Gift types">
                <Check label="Offer monthly gifts" checked={c.payments.offerMonthly} onChange={(v) => pay({ offerMonthly: v })} />
                <Check label="Offer one-off gifts" checked={c.payments.offerOneOff} onChange={(v) => pay({ offerOneOff: v })} />
                {c.payments.offerMonthly && c.payments.offerOneOff && (
                  <Choice
                    label="The form opens on"
                    value={c.payments.defaultFreq}
                    options={[["monthly", "Monthly"], ["once", "One-off"]]}
                    onChange={(v) => pay({ defaultFreq: v as "monthly" | "once" })}
                  />
                )}
              </Section>

              <Section title="Amounts" hint="Amounts are in pounds. Donors can always type their own amount between the smallest and largest gift.">
                <div className="grid2">
                  <NumField label="Smallest gift (£)" value={c.payments.minAmount} min={1} max={LIMITS.maxAmount} step={0.01} onChange={(v) => pay({ minAmount: v })} />
                  <NumField label="Largest gift (£)" value={c.payments.maxAmount} min={1} max={LIMITS.maxAmount} step={0.01} onChange={(v) => pay({ maxAmount: v })} />
                </div>
                {c.payments.offerMonthly && (
                  <div className="grid2">
                    <ListField
                      label="Monthly amount buttons"
                      hint={`Up to ${LIMITS.maxPresets}, separated by commas.`}
                      value={c.payments.monthlyPresets}
                      onChange={(v) => pay({ monthlyPresets: v, defaultMonthly: v.includes(c.payments.defaultMonthly) ? c.payments.defaultMonthly : v[0] })}
                    />
                    <Choice
                      label="Selected to start with"
                      value={String(c.payments.defaultMonthly)}
                      options={c.payments.monthlyPresets.map((n) => [String(n), `£${n}`])}
                      onChange={(v) => pay({ defaultMonthly: Number(v) })}
                    />
                  </div>
                )}
                {c.payments.offerOneOff && (
                  <div className="grid2">
                    <ListField
                      label="One-off amount buttons"
                      hint={`Up to ${LIMITS.maxPresets}, separated by commas.`}
                      value={c.payments.oneOffPresets}
                      onChange={(v) => pay({ oneOffPresets: v, defaultOneOff: v.includes(c.payments.defaultOneOff) ? c.payments.defaultOneOff : v[0] })}
                    />
                    <Choice
                      label="Selected to start with"
                      value={String(c.payments.defaultOneOff)}
                      options={c.payments.oneOffPresets.map((n) => [String(n), `£${n}`])}
                      onChange={(v) => pay({ defaultOneOff: Number(v) })}
                    />
                  </div>
                )}
              </Section>

              {c.payments.offerMonthly && (
                <Section title="Monthly gifts">
                  <Check label="Direct Debit" hint="Lowest fees. Needs Bacs Direct Debit turned on in Stripe." checked={c.payments.allowDirectDebit} onChange={(v) => pay({ allowDirectDebit: v })} />
                  <Check label="Card" checked={c.payments.allowCardMonthly} onChange={(v) => pay({ allowCardMonthly: v })} />
                  {c.payments.allowDirectDebit && c.payments.allowCardMonthly && (
                    <Choice
                      label="Selected to start with"
                      value={c.payments.defaultMethod}
                      options={[["dd", "Direct Debit"], ["card", "Card"]]}
                      onChange={(v) => pay({ defaultMethod: v as "dd" | "card" })}
                    />
                  )}
                  <h3 className="a-sub">How long a gift can run</h3>
                  <Check label="Until the donor cancels" checked={c.payments.allowOngoing} onChange={(v) => pay({ allowOngoing: v })} />
                  <ListField
                    label="Fixed lengths to offer (months)"
                    hint={`Up to ${LIMITS.maxDurationButtons}, separated by commas, e.g. 3, 6, 12. Leave empty for none.`}
                    whole
                    allowEmpty
                    value={c.payments.durationOptions}
                    onChange={(v) => pay({ durationOptions: v })}
                  />
                  <Check label="Let donors type their own number of months" checked={c.payments.allowCustomMonths} onChange={(v) => pay({ allowCustomMonths: v })} />
                  {c.payments.allowCustomMonths && (
                    <div className="grid2">
                      <NumField label="Fewest months" value={c.payments.minMonths} min={1} max={LIMITS.maxMonths} step={1} onChange={(v) => pay({ minMonths: v })} />
                      <NumField label="Most months" value={c.payments.maxMonths} min={1} max={LIMITS.maxMonths} step={1} onChange={(v) => pay({ maxMonths: v })} />
                    </div>
                  )}
                  <p className="muted small">
                    Donors pick a collection day from the 1st to the 28th. The Direct Debit timing (first collection at
                    least 10 days away, requested 3 days early) follows the banks’ rules, so it stays in the website code.
                  </p>
                </Section>
              )}

              <Section title="Gift Aid">
                <div className={`toggle-card ${c.donations.giftAidEnabled ? "on" : ""}`}>
                  <div>
                    <strong>Show the Gift Aid option on the donation form</strong>
                    <p className="muted small">
                      Only switch this on once the charity is registered with HMRC for Gift Aid. Every admin gets an
                      email whenever this setting changes.
                    </p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={c.donations.giftAidEnabled}
                    aria-label="Gift Aid on the donation form"
                    className="switch"
                    onClick={() => setIn("donations", "giftAidEnabled", !c.donations.giftAidEnabled)}
                  >
                    <span />
                  </button>
                </div>
                <p className="muted small">
                  Gift Aid declarations (name, home address, postcode and date) are saved on each donor’s record in
                  Stripe, under Customers → Metadata.
                </p>
              </Section>

              <Section
                title="Stripe connection"
                hint="Read only. The Stripe keys are kept in Railway → Variables, not here, so that nobody with an admin login can send donations to a different Stripe account."
              >
                <ul className="status-list">
                  <StatusRow label="Secret key" mode={stripe.secretKey} />
                  <StatusRow label="Publishable key (payment fields)" mode={stripe.publishableKey} />
                  <li><span>Webhook secret</span><b className={stripe.webhook ? "good" : "bad"}>{stripe.webhook ? "Set" : "Missing"}</b></li>
                  <li><span>“Manage your donation” link</span><b className={stripe.portal ? "good" : "muted"}>{stripe.portal ? "Set" : "Not set (optional)"}</b></li>
                </ul>
                {stripe.secretKey !== stripe.publishableKey && stripe.secretKey !== "missing" && stripe.publishableKey !== "missing" && (
                  <p className="alert small">The secret and publishable keys are from different modes. Both must be test keys, or both live keys.</p>
                )}
              </Section>

              <Section
                title="Second Stripe account"
                hint="When this is on, the donation form starts with a “Give to” choice, so a donor can send their gift to the second Stripe account instead. The main account stays selected unless they change it."
              >
                <div className={`toggle-card ${c.donations.secondAccountEnabled ? "on" : ""}`}>
                  <div>
                    <strong>Show the second account on the donation form</strong>
                    <p className="muted small">
                      Every admin gets an email whenever this setting changes.
                      {stripe2.secretKey === "missing" || stripe2.publishableKey === "missing"
                        ? " The second account’s keys aren’t in Railway yet, so the choice stays hidden until they are."
                        : ""}
                    </p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={c.donations.secondAccountEnabled}
                    aria-label="Second Stripe account on the donation form"
                    className="switch"
                    onClick={() => setIn("donations", "secondAccountEnabled", !c.donations.secondAccountEnabled)}
                  >
                    <span />
                  </button>
                </div>
                <div className="grid2">
                  <Field
                    label="Name shown for the main account"
                    value={c.donations.mainAccountLabel}
                    onChange={(v) => setIn("donations", "mainAccountLabel", v)}
                    max={40}
                  />
                  <Field
                    label="Name shown for the second account"
                    value={c.donations.secondAccountLabel}
                    onChange={(v) => setIn("donations", "secondAccountLabel", v)}
                    max={40}
                  />
                </div>
                <ul className="status-list">
                  <StatusRow label="Secret key (STRIPE_SECRET_KEY_2)" mode={stripe2.secretKey} />
                  <StatusRow label="Publishable key (STRIPE_PUBLISHABLE_KEY_2)" mode={stripe2.publishableKey} />
                  <li><span>Webhook secret (STRIPE_WEBHOOK_SECRET_2)</span><b className={stripe2.webhook ? "good" : "bad"}>{stripe2.webhook ? "Set" : "Missing"}</b></li>
                  <li><span>“Manage your donation” link (STRIPE_PORTAL_LOGIN_URL_2)</span><b className={stripe2.portal ? "good" : "muted"}>{stripe2.portal ? "Set" : "Not set (optional)"}</b></li>
                </ul>
                <details className="howto">
                  <summary>How to connect the second account</summary>
                  <ol>
                    <li>In the second Stripe account, do steps 1 to 4 of “How to switch to a different Stripe account” below (payment methods, public name, receipts).</li>
                    <li><b>Developers → API keys:</b> copy the publishable key (pk_) and secret key (sk_).</li>
                    <li>
                      <b>Developers → Webhooks → Add endpoint:</b> URL{" "}
                      <code>https://www.belzlb.org/api/stripe/webhook?account=2</code>, event{" "}
                      <code>checkout.session.completed</code>. Copy its signing secret (whsec_).
                    </li>
                    <li>
                      In Railway (service belzlb → Variables), paste them into <code>STRIPE_PUBLISHABLE_KEY_2</code>,{" "}
                      <code>STRIPE_SECRET_KEY_2</code> and <code>STRIPE_WEBHOOK_SECRET_2</code>, then click <b>Deploy</b>.
                    </li>
                    <li>Come back here, switch the second account on, and save.</li>
                  </ol>
                </details>
              </Section>

              <Section title="How to switch to a different Stripe account">
                <details className="howto">
                  <summary>Show step-by-step instructions</summary>
                  <p className="a-sub">A. In the new Stripe account (dashboard.stripe.com)</p>
                  <ol>
                    <li>Switch to the new account using the account menu at the top left.</li>
                    <li><b>Settings → Payment methods:</b> turn on <b>Cards</b> and <b>Bacs Direct Debit</b>.</li>
                    <li><b>Settings → Public details:</b> set the business name to the charity’s name. It appears on bank statements and on the Direct Debit mandate.</li>
                    <li><b>Settings → Customer emails:</b> turn on <b>Successful payments</b>, so donors get receipts.</li>
                    <li><b>Developers → API keys:</b> copy the <b>Publishable key</b> (starts pk_) and the <b>Secret key</b> (starts sk_).</li>
                    <li>
                      <b>Developers → Webhooks → Add endpoint:</b> URL <code>https://www.belzlb.org/api/stripe/webhook</code>,
                      event <code>checkout.session.completed</code>. Save, then copy the <b>Signing secret</b> (starts whsec_).
                    </li>
                  </ol>
                  <p className="a-sub">B. In Railway (project “Belz lb”, service belzlb → Variables)</p>
                  <ol start={7}>
                    <li>
                      Replace <code>STRIPE_PUBLISHABLE_KEY</code> (pk_…), <code>STRIPE_SECRET_KEY</code> (sk_…) and{" "}
                      <code>STRIPE_WEBHOOK_SECRET</code> (whsec_…) with the new values.
                    </li>
                    <li>
                      If <code>STRIPE_PORTAL_LOGIN_URL</code> is set, replace it with the new account’s link
                      (Stripe: Settings → Customer portal), or delete it.
                    </li>
                    <li>Click <b>Deploy</b> to apply the changes. It takes a couple of minutes.</li>
                  </ol>
                  <p className="a-sub">C. Test</p>
                  <ol start={10}>
                    <li>Make a small donation on the website and check that it appears in the new Stripe account. The “Stripe connection” box above should show every row as set.</li>
                  </ol>
                  <p className="muted small">
                    Donors who already signed up keep paying into the old account. Their monthly gifts can’t be moved
                    over automatically.
                  </p>
                </details>
              </Section>
            </>
          )}

          {tab === "bank" && (
            <>
              <Section title="Bank transfer details" hint="Shown under the donation form for donors who prefer to pay by bank transfer.">
                <div className={`lock-note ${bankUnlocked ? "open" : ""}`}>
                  {bankUnlocked ? (
                    <>You can change these for the next {Math.max(1, Math.ceil((bankEditableUntil - now) / 60_000))} minutes, because you logged in recently.</>
                  ) : (
                    <>
                      For security, bank details can only be changed within 15 minutes of logging in.{" "}
                      <a className="a-link" href="/admin/login">Log in again</a> to change them.
                    </>
                  )}
                </div>
                <Check label="Show bank transfer details on the website" checked={c.bank.show} disabled={!bankUnlocked} onChange={(v) => setIn("bank", "show", v)} />
                <Field label="Account name" value={c.bank.accountName} onChange={(v) => setIn("bank", "accountName", v)} max={70} disabled={!bankUnlocked} />
                <div className="grid2">
                  <Field label="Sort code" placeholder="12-34-56" value={c.bank.sortCode} onChange={(v) => setIn("bank", "sortCode", v)} max={20} disabled={!bankUnlocked} />
                  <Field label="Account number" placeholder="8 digits" value={c.bank.accountNumber} onChange={(v) => setIn("bank", "accountNumber", v)} max={20} disabled={!bankUnlocked} />
                </div>
                <Field
                  label="Reference donors should use"
                  hint="So the treasurer can tell who gave, e.g. “DONATION + your surname”."
                  value={c.bank.reference}
                  onChange={(v) => setIn("bank", "reference", v)}
                  max={60}
                  disabled={!bankUnlocked}
                />
                {bankDirty && (
                  <p className="muted small">
                    When you save, every admin is emailed the old and new details. If that email can’t be sent, the
                    change is not made.
                  </p>
                )}
                {saved.bank.updatedAt && (
                  <p className="muted small">
                    Last changed {new Date(saved.bank.updatedAt).toLocaleString("en-GB")} by {saved.bank.updatedBy}.
                  </p>
                )}
              </Section>
            </>
          )}
        </div>
      </main>
    </div>
  );
}

/* ── Building blocks ───────────────────────────────────── */

function Section({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <section className="a-section">
      <h2>{title}</h2>
      {hint && <p className="muted small">{hint}</p>}
      <div className="stack">{children}</div>
    </section>
  );
}


function Field({
  label, value, onChange, hint, placeholder, max, multiline, disabled,
}: {
  label: string; value: string; onChange: (v: string) => void; hint?: string; placeholder?: string; max: number; multiline?: boolean; disabled?: boolean;
}) {
  const id = useId();
  return (
    <div className="a-field">
      <label htmlFor={id}>{label}</label>
      {hint && <span className="muted small">{hint}</span>}
      {multiline ? (
        <textarea id={id} className="a-input" disabled={disabled} rows={3} maxLength={max} placeholder={placeholder} value={value} onChange={(e) => onChange(e.target.value)} />
      ) : (
        <input id={id} className="a-input" disabled={disabled} maxLength={max} placeholder={placeholder} value={value} onChange={(e) => onChange(e.target.value)} />
      )}
    </div>
  );
}

function Check({
  label, hint, checked, onChange, disabled,
}: {
  label: string; hint?: string; checked: boolean; onChange: (v: boolean) => void; disabled?: boolean;
}) {
  return (
    <label className="check">
      <input type="checkbox" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      <span>
        {label}
        {hint && <span className="muted small" style={{ display: "block" }}>{hint}</span>}
      </span>
    </label>
  );
}

function Choice({
  label, value, options, onChange,
}: {
  label: string; value: string; options: [string, string][]; onChange: (v: string) => void;
}) {
  const id = useId();
  return (
    <div className="a-field">
      <label htmlFor={id}>{label}</label>
      <select id={id} className="a-input" value={value} onChange={(e) => onChange(e.target.value)}>
        {options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </select>
    </div>
  );
}

/** A number box that only passes on valid numbers, so typing isn't interrupted. */
function NumField({
  label, value, onChange, min, max, step,
}: {
  label: string; value: number; onChange: (v: number) => void; min: number; max: number; step: number;
}) {
  const id = useId();
  const [text, setText] = useState(String(value));
  useEffect(() => { if (Number(text) !== value) setText(String(value)); }, [value]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="a-field">
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        className="a-input"
        type="number"
        inputMode="decimal"
        min={min}
        max={max}
        step={step}
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          const n = Number(e.target.value);
          if (e.target.value !== "" && Number.isFinite(n)) onChange(step === 1 ? Math.round(n) : n);
        }}
        onBlur={() => setText(String(value))}
      />
    </div>
  );
}

/** A comma-separated list of numbers. Applied when the box loses focus. */
function ListField({
  label, hint, value, onChange, whole, allowEmpty,
}: {
  label: string; hint?: string; value: number[]; onChange: (v: number[]) => void; whole?: boolean; allowEmpty?: boolean;
}) {
  const id = useId();
  const shown = value.join(", ");
  const [text, setText] = useState(shown);
  const [error, setError] = useState("");
  useEffect(() => setText(shown), [shown]);
  function apply() {
    const parts = text.split(/[,\s]+/).map((p) => p.replace(/^£/, "")).filter(Boolean);
    const nums = parts.map(Number);
    if (nums.some((n) => !Number.isFinite(n) || n <= 0 || (whole && !Number.isInteger(n)))) {
      setError(whole ? "Use whole numbers, separated by commas." : "Use amounts like 5, 10, 25.");
      return;
    }
    const list = [...new Set(nums.map((n) => Math.round(n * 100) / 100))].slice(0, 6);
    if (!list.length && !allowEmpty) {
      setError("Add at least one amount.");
      return;
    }
    setError("");
    onChange(whole ? list.sort((a, b) => a - b) : list);
    setText(list.join(", "));
  }
  return (
    <div className="a-field">
      <label htmlFor={id}>{label}</label>
      {hint && <span className="muted small">{hint}</span>}
      <input
        id={id}
        className="a-input"
        value={text}
        onChange={(e) => setText(e.target.value)}
        onBlur={apply}
        onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); apply(); } }}
      />
      {error && <span className="alert small" role="alert">{error}</span>}
    </div>
  );
}

function StatusRow({ label, mode }: { label: string; mode: KeyMode }) {
  const text = { live: "Live key", test: "Test key (no real money)", unknown: "Set, but not a Stripe key", missing: "Missing" }[mode];
  return (
    <li>
      <span>{label}</span>
      <b className={mode === "live" ? "good" : mode === "test" ? "warn" : "bad"}>{text}</b>
    </li>
  );
}

function ImageField({
  label,
  value,
  onChange,
  hint = "JPG, PNG or WebP, under 4 MB. Landscape works best.",
  accept = "image/jpeg,image/png,image/webp,image/avif",
  fit = "cover",
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  hint?: string;
  accept?: string;
  fit?: "cover" | "contain";
}) {
  const id = useId();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function upload(file: File) {
    setBusy(true);
    setError("");
    try {
      const form = new FormData();
      form.append("file", file);
      const res = await fetch("/api/admin/upload", { method: "POST", body: form });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Upload failed.");
      onChange(data.url);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="a-field">
      <span className="label">{label}</span>
      <div className="image-field">
        <div className={`thumb ${fit === "contain" ? "contain" : ""}`}>{value ? <img src={value} alt="" /> : <span className="muted small">No image</span>}</div>
        <div className="image-actions">
          <label htmlFor={id} className="a-btn ghost">{busy ? "Uploading…" : value ? "Replace image" : "Upload image"}</label>
          <input
            id={id}
            type="file"
            accept={accept}
            className="sr-only"
            disabled={busy}
            onChange={(e) => { const f = e.target.files?.[0]; if (f) upload(f); e.target.value = ""; }}
          />
          {value && <button type="button" className="a-link" onClick={() => onChange("")}>Remove</button>}
          <span className="muted small">{hint}</span>
          {error && <span className="alert small" role="alert">{error}</span>}
        </div>
      </div>
    </div>
  );
}

function ListEditor<T extends { id: string }>({
  items, onChange, blank, render, title, addLabel, max,
}: {
  items: T[];
  onChange: (v: T[]) => void;
  blank: () => T;
  render: (item: T, update: (patch: Partial<T>) => void) => React.ReactNode;
  title: (item: T, index: number) => string;
  addLabel: string;
  max: number;
}) {
  const move = (i: number, d: -1 | 1) => {
    const j = i + d;
    if (j < 0 || j >= items.length) return;
    const next = items.slice();
    [next[i], next[j]] = [next[j], next[i]];
    onChange(next);
  };
  return (
    <div className="stack">
      {items.length === 0 && <p className="muted">Nothing here yet.</p>}
      {items.map((item, i) => (
        <div key={item.id} className="item">
          <div className="item-head">
            <strong>{title(item, i)}</strong>
            <div className="item-tools">
              <button type="button" className="icon" aria-label="Move up" disabled={i === 0} onClick={() => move(i, -1)}>↑</button>
              <button type="button" className="icon" aria-label="Move down" disabled={i === items.length - 1} onClick={() => move(i, 1)}>↓</button>
              <button
                type="button"
                className="a-link danger"
                onClick={() => { if (confirm("Remove this item? You can still discard before saving.")) onChange(items.filter((x) => x.id !== item.id)); }}
              >
                Remove
              </button>
            </div>
          </div>
          <div className="stack">{render(item, (patch) => onChange(items.map((x) => (x.id === item.id ? { ...x, ...patch } : x))))}</div>
        </div>
      ))}
      {items.length < max && (
        <button type="button" className="a-btn ghost add" onClick={() => onChange([...items, blank()])}>
          + {addLabel}
        </button>
      )}
    </div>
  );
}
