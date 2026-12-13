/**
 * Donation options that admins can change in the admin panel
 * (Admin → Donations). The defaults below are the values the site used
 * before these settings became editable.
 *
 * Stripe keys are NOT here: they stay in Railway variables, so nobody with
 * an admin login can point donations at a different Stripe account.
 * Direct Debit timing rules stay in config/site.ts because they follow
 * the banks' rules, not the charity's choices.
 */

export type PaymentSettings = {
  /** Offer monthly gifts. */
  offerMonthly: boolean;
  /** Offer one-off gifts. */
  offerOneOff: boolean;
  /** Which tab the form opens on when both are offered. */
  defaultFreq: "monthly" | "once";
  /** Preset amount buttons, in pounds. */
  monthlyPresets: number[];
  oneOffPresets: number[];
  /** The preset selected when the form opens. */
  defaultMonthly: number;
  defaultOneOff: number;
  /** Smallest and largest gift accepted, in pounds. */
  minAmount: number;
  maxAmount: number;
  /** Monthly gifts: which ways to pay are offered. */
  allowDirectDebit: boolean;
  allowCardMonthly: boolean;
  defaultMethod: "dd" | "card";
  /** Monthly gifts: "until I cancel" option. */
  allowOngoing: boolean;
  /** Monthly gifts: fixed-length buttons, in months. */
  durationOptions: number[];
  /** Monthly gifts: let the donor type their own number of months. */
  allowCustomMonths: boolean;
  minMonths: number;
  maxMonths: number;
};

export type BankSettings = {
  /** Show the bank transfer box under the donation form. */
  show: boolean;
  accountName: string;
  sortCode: string;
  accountNumber: string;
  reference: string;
  /** Set by the server whenever the details change. */
  updatedAt: string | null;
  updatedBy: string | null;
};

export const DEFAULT_PAYMENTS: PaymentSettings = {
  offerMonthly: true,
  offerOneOff: true,
  defaultFreq: "monthly",
  monthlyPresets: [5, 10, 25, 50],
  oneOffPresets: [10, 25, 50, 100],
  defaultMonthly: 10,
  defaultOneOff: 25,
  minAmount: 1,
  maxAmount: 10000,
  allowDirectDebit: true,
  allowCardMonthly: true,
  defaultMethod: "dd",
  allowOngoing: true,
  durationOptions: [3, 6, 12],
  allowCustomMonths: true,
  minMonths: 2,
  maxMonths: 120,
};

export const DEFAULT_BANK: BankSettings = {
  show: true,
  accountName: "[ACCOUNT NAME]",
  sortCode: "[00-00-00]",
  accountNumber: "[00000000]",
  reference: "DONATION + your surname",
  updatedAt: null,
  updatedBy: null,
};

/** Hard limits the admin panel can't go beyond. */
export const LIMITS = {
  /** Stripe's own maximum for a single card or Bacs payment is far higher; this just catches typos. */
  maxAmount: 100000,
  maxPresets: 6,
  maxDurationButtons: 6,
  /** Stripe subscriptions can't usefully run longer than this. */
  maxMonths: 240,
};

const bool = (v: unknown, fallback: boolean) => (typeof v === "boolean" ? v : fallback);

const pounds = (v: unknown): number | null => {
  const n = typeof v === "string" ? Number(v) : v;
  if (typeof n !== "number" || !Number.isFinite(n)) return null;
  return Math.round(n * 100) / 100;
};

const wholeNumber = (v: unknown): number | null => {
  const n = typeof v === "string" ? Number(v) : v;
  return typeof n === "number" && Number.isInteger(n) ? n : null;
};

/**
 * Cleans payment settings from the admin panel. Never fails: anything
 * invalid falls back to the previous value, and contradictions are fixed
 * (e.g. if both frequencies are switched off, monthly stays on).
 * The editor shows the same problems before saving, so this is a backstop.
 */
export function sanitizePayments(input: unknown, prev: PaymentSettings): PaymentSettings {
  const i = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;

  let minAmount = pounds(i.minAmount) ?? prev.minAmount;
  let maxAmount = pounds(i.maxAmount) ?? prev.maxAmount;
  minAmount = Math.min(Math.max(minAmount, 1), LIMITS.maxAmount);
  maxAmount = Math.min(Math.max(maxAmount, minAmount), LIMITS.maxAmount);

  const inRange = (n: number) => n >= minAmount && n <= maxAmount;
  const presets = (v: unknown, fallback: number[]) => {
    const source = Array.isArray(v) ? v.map(pounds) : fallback;
    const list = [...new Set(source.filter((n): n is number => n !== null && inRange(n)))].slice(0, LIMITS.maxPresets);
    if (list.length) return list;
    const kept = fallback.filter(inRange);
    return kept.length ? kept : [minAmount];
  };
  const monthlyPresets = presets(i.monthlyPresets, prev.monthlyPresets);
  const oneOffPresets = presets(i.oneOffPresets, prev.oneOffPresets);
  const pick = (v: unknown, list: number[]) => {
    const n = pounds(v);
    return n !== null && list.includes(n) ? n : list[0];
  };

  let offerMonthly = bool(i.offerMonthly, prev.offerMonthly);
  const offerOneOff = bool(i.offerOneOff, prev.offerOneOff);
  if (!offerMonthly && !offerOneOff) offerMonthly = true;
  let defaultFreq: "monthly" | "once" = i.defaultFreq === "once" ? "once" : i.defaultFreq === "monthly" ? "monthly" : prev.defaultFreq;
  if (defaultFreq === "monthly" && !offerMonthly) defaultFreq = "once";
  if (defaultFreq === "once" && !offerOneOff) defaultFreq = "monthly";

  let allowDirectDebit = bool(i.allowDirectDebit, prev.allowDirectDebit);
  const allowCardMonthly = bool(i.allowCardMonthly, prev.allowCardMonthly);
  if (!allowDirectDebit && !allowCardMonthly) allowDirectDebit = true;
  let defaultMethod: "dd" | "card" = i.defaultMethod === "card" ? "card" : i.defaultMethod === "dd" ? "dd" : prev.defaultMethod;
  if (defaultMethod === "dd" && !allowDirectDebit) defaultMethod = "card";
  if (defaultMethod === "card" && !allowCardMonthly) defaultMethod = "dd";

  let minMonths = wholeNumber(i.minMonths) ?? prev.minMonths;
  let maxMonths = wholeNumber(i.maxMonths) ?? prev.maxMonths;
  minMonths = Math.min(Math.max(minMonths, 1), LIMITS.maxMonths);
  maxMonths = Math.min(Math.max(maxMonths, minMonths), LIMITS.maxMonths);

  const durationOptions = Array.isArray(i.durationOptions)
    ? [...new Set(i.durationOptions.map(wholeNumber).filter((n): n is number => n !== null && n >= 1 && n <= LIMITS.maxMonths))]
        .sort((a, b) => a - b)
        .slice(0, LIMITS.maxDurationButtons)
    : prev.durationOptions;

  const allowCustomMonths = bool(i.allowCustomMonths, prev.allowCustomMonths);
  let allowOngoing = bool(i.allowOngoing, prev.allowOngoing);
  if (!allowOngoing && durationOptions.length === 0 && !allowCustomMonths) allowOngoing = true;

  return {
    offerMonthly,
    offerOneOff,
    defaultFreq,
    monthlyPresets,
    oneOffPresets,
    defaultMonthly: pick(i.defaultMonthly, monthlyPresets),
    defaultOneOff: pick(i.defaultOneOff, oneOffPresets),
    minAmount,
    maxAmount,
    allowDirectDebit,
    allowCardMonthly,
    defaultMethod,
    allowOngoing,
    durationOptions,
    allowCustomMonths,
    minMonths,
    maxMonths,
  };
}

/** Problems to show in the admin panel before saving. */
export function paymentProblems(p: PaymentSettings): string[] {
  const out: string[] = [];
  if (!p.offerMonthly && !p.offerOneOff) out.push("Offer at least one of monthly or one-off gifts.");
  if (p.offerMonthly && !p.allowDirectDebit && !p.allowCardMonthly) out.push("Allow at least one way to pay monthly gifts.");
  if (!(p.minAmount >= 1)) out.push("The smallest gift must be at least £1.");
  if (!(p.maxAmount >= p.minAmount)) out.push("The largest gift must be more than the smallest.");
  if (p.maxAmount > LIMITS.maxAmount) out.push(`The largest gift can be at most £${LIMITS.maxAmount.toLocaleString("en-GB")}.`);
  const outside = (l: number[]) => l.some((n) => n < p.minAmount || n > p.maxAmount);
  if (p.offerMonthly && (p.monthlyPresets.length === 0 || outside(p.monthlyPresets)))
    out.push("Monthly amount buttons must be between the smallest and largest gift.");
  if (p.offerOneOff && (p.oneOffPresets.length === 0 || outside(p.oneOffPresets)))
    out.push("One-off amount buttons must be between the smallest and largest gift.");
  if (p.offerMonthly && !p.allowOngoing && p.durationOptions.length === 0 && !p.allowCustomMonths)
    out.push("Offer at least one length for monthly gifts.");
  if (p.allowCustomMonths && !(p.maxMonths >= p.minMonths)) out.push("The longest number of months must be more than the shortest.");
  return out;
}

const text = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/[\u0000-\u001f]/g, " ").trim().slice(0, max) : "");

/**
 * Cleans bank details. Returns an error message instead of guessing, because
 * a silently "fixed" sort code or account number would send money astray.
 * Placeholder values (in [brackets]) are allowed so the defaults can be saved.
 */
export function sanitizeBank(
  input: unknown,
  prev: BankSettings,
): { ok: true; bank: BankSettings } | { ok: false; error: string } {
  const i = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
  const placeholder = (s: string) => /^\[.*\]$/.test(s);

  const accountName = text(i.accountName, 70);
  const reference = text(i.reference, 60);
  let sortCode = text(i.sortCode, 20);
  let accountNumber = text(i.accountNumber, 20);

  if (!placeholder(sortCode)) {
    const digits = sortCode.replace(/[\s-]/g, "");
    if (!/^\d{6}$/.test(digits)) return { ok: false, error: "The sort code must be 6 digits, like 12-34-56." };
    sortCode = `${digits.slice(0, 2)}-${digits.slice(2, 4)}-${digits.slice(4)}`;
  }
  if (!placeholder(accountNumber)) {
    const digits = accountNumber.replace(/\s/g, "");
    if (!/^\d{8}$/.test(digits)) return { ok: false, error: "The account number must be 8 digits." };
    accountNumber = digits;
  }
  if (!accountName) return { ok: false, error: "Enter the account name for bank transfers." };

  return {
    ok: true,
    bank: {
      show: bool(i.show, prev.show),
      accountName,
      sortCode,
      accountNumber,
      reference,
      updatedAt: prev.updatedAt,
      updatedBy: prev.updatedBy,
    },
  };
}

/** True when the details donors would copy have changed. */
export function bankChanged(a: BankSettings, b: BankSettings) {
  return (
    a.accountName !== b.accountName ||
    a.sortCode !== b.sortCode ||
    a.accountNumber !== b.accountNumber ||
    a.reference !== b.reference ||
    a.show !== b.show
  );
}
