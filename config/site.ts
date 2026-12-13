/**
 * Direct Debit and card timing rules. These follow the banks' and Stripe's
 * rules rather than the charity's choices, so they stay in the code.
 *
 * Donation amounts, frequencies, ways to pay and lengths are edited in the
 * admin panel (Admin → Donations); bank details in Admin → Bank transfer.
 * Their starting values are in lib/donation-settings.ts.
 */
export const DONATION_RULES = {
  /**
   * A new Direct Debit mandate takes about 5 working days before money can
   * leave the donor's account, so the first collection date offered is at
   * least this many calendar days away.
   */
  ddEarliestDays: 10,
  /**
   * Stripe requests a Bacs payment and the money leaves the donor's account
   * about 2 working days later. We request it this many calendar days before
   * the date the donor picked, so the money leaves on (or very close to) it.
   */
  ddLeadDays: 3,
  /** Card subscriptions: first charge at least this many days away. */
  cardEarliestDays: 2,
} as const;
