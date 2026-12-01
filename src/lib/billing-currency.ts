/**
 * Regional billing: country → currency + fixed local plan/pack prices.
 * Plan base marketing prices: Pro ₹599 / Plus ₹1,299 (INR).
 */

export type BillingCurrency = "inr" | "usd" | "eur" | "gbp";

export type CountryOption = {
  code: string;
  name: string;
  currency: BillingCurrency;
};

/** Countries users can pick on their profile. */
export const BILLING_COUNTRIES: CountryOption[] = [
  { code: "IN", name: "India", currency: "inr" },
  { code: "US", name: "United States", currency: "usd" },
  { code: "GB", name: "United Kingdom", currency: "gbp" },
  { code: "DE", name: "Germany", currency: "eur" },
  { code: "FR", name: "France", currency: "eur" },
  { code: "NL", name: "Netherlands", currency: "eur" },
  { code: "IE", name: "Ireland", currency: "eur" },
  { code: "AU", name: "Australia", currency: "usd" },
  { code: "CA", name: "Canada", currency: "usd" },
  { code: "SG", name: "Singapore", currency: "usd" },
  { code: "AE", name: "United Arab Emirates", currency: "usd" },
  { code: "OTHER", name: "Other / rest of world", currency: "usd" },
];

const COUNTRY_BY_CODE = new Map(
  BILLING_COUNTRIES.map((c) => [c.code, c] as const),
);

/** Plan prices in minor units (paise / cents) by currency. */
export const PLAN_PRICES: Record<
  BillingCurrency,
  { pro: number; plus: number }
> = {
  inr: { pro: 59_900, plus: 129_900 }, // ₹599 / ₹1,299
  usd: { pro: 799, plus: 1_599 }, // $7.99 / $15.99
  eur: { pro: 749, plus: 1_499 }, // €7.49 / €14.99
  gbp: { pro: 649, plus: 1_299 }, // £6.49 / £12.99
};

/** Credit pack prices in minor units (USD catalog converted to local). */
export const CREDIT_PACK_PRICES: Record<
  BillingCurrency,
  { topup_10k: number; topup_50k: number; topup_150k: number }
> = {
  usd: { topup_10k: 1_200, topup_50k: 4_500, topup_150k: 9_900 },
  inr: { topup_10k: 99_900, topup_50k: 379_900, topup_150k: 799_900 }, // ₹999 / ₹3,799 / ₹7,999
  eur: { topup_10k: 1_100, topup_50k: 4_200, topup_150k: 9_200 },
  gbp: { topup_10k: 950, topup_50k: 3_600, topup_150k: 7_900 },
};

const CURRENCY_LOCALE: Record<BillingCurrency, string> = {
  inr: "en-IN",
  usd: "en-US",
  eur: "en-IE",
  gbp: "en-GB",
};

const CURRENCY_CODE: Record<BillingCurrency, string> = {
  inr: "INR",
  usd: "USD",
  eur: "EUR",
  gbp: "GBP",
};

const CURRENCY_NAME: Record<BillingCurrency, string> = {
  inr: "Indian Rupee",
  usd: "US Dollar",
  eur: "Euro",
  gbp: "British Pound",
};

export function currencyDisplayLabel(currency: BillingCurrency): string {
  return `${CURRENCY_CODE[currency]} — ${CURRENCY_NAME[currency]}`;
}

export function normalizeCountryCode(
  code: string | null | undefined,
): string | null {
  if (!code) return null;
  const upper = code.trim().toUpperCase();
  if (upper === "OTHER") return "OTHER";
  if (COUNTRY_BY_CODE.has(upper)) return upper;
  return null;
}

export function currencyFromCountry(
  country: string | null | undefined,
): BillingCurrency {
  const code = normalizeCountryCode(country);
  if (!code) return "usd";
  return COUNTRY_BY_CODE.get(code)?.currency ?? "usd";
}

export function formatMoney(
  amountMinor: number,
  currency: BillingCurrency,
): string {
  return new Intl.NumberFormat(CURRENCY_LOCALE[currency], {
    style: "currency",
    currency: CURRENCY_CODE[currency],
    maximumFractionDigits: amountMinor % 100 === 0 ? 0 : 2,
  }).format(amountMinor / 100);
}

export function planAmountMinor(
  productId: "pro_30d" | "plus_30d",
  currency: BillingCurrency,
): number {
  const prices = PLAN_PRICES[currency];
  return productId === "pro_30d" ? prices.pro : prices.plus;
}

export function creditPackAmountMinor(
  packId: "topup_10k" | "topup_50k" | "topup_150k",
  currency: BillingCurrency,
): number {
  return CREDIT_PACK_PRICES[currency][packId];
}

export function priceLabelForPlan(
  plan: "FREE" | "BASIC" | "PRO",
  currency: BillingCurrency,
): { priceLabel: string; cadence: string } {
  if (plan === "FREE") {
    return {
      priceLabel: formatMoney(0, currency),
      cadence: "forever",
    };
  }
  const amount =
    plan === "BASIC"
      ? PLAN_PRICES[currency].pro
      : PLAN_PRICES[currency].plus;
  return {
    priceLabel: formatMoney(amount, currency),
    cadence: "/ 30 days",
  };
}

/**
 * Best-effort country from browser locale / timezone (client-only).
 */
export function suggestCountryFromBrowser(): string {
  if (typeof navigator === "undefined") return "US";

  const locale = navigator.language || "en-US";
  const region = locale.split("-")[1]?.toUpperCase();
  if (region && COUNTRY_BY_CODE.has(region)) return region;

  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || "";
    if (tz.startsWith("Asia/Kolkata") || tz.startsWith("Asia/Calcutta")) {
      return "IN";
    }
    if (tz.startsWith("Europe/London")) return "GB";
    if (
      tz.startsWith("Europe/Berlin") ||
      tz.startsWith("Europe/Paris") ||
      tz.startsWith("Europe/Amsterdam") ||
      tz.startsWith("Europe/Dublin")
    ) {
      if (tz.includes("Berlin")) return "DE";
      if (tz.includes("Paris")) return "FR";
      if (tz.includes("Amsterdam")) return "NL";
      if (tz.includes("Dublin")) return "IE";
      return "DE";
    }
    if (tz.startsWith("Australia/")) return "AU";
    if (tz.startsWith("America/Toronto") || tz.startsWith("America/Vancouver")) {
      return "CA";
    }
    if (tz.startsWith("Asia/Singapore")) return "SG";
    if (tz.startsWith("Asia/Dubai")) return "AE";
    if (tz.startsWith("America/")) return "US";
  } catch {
    // ignore
  }

  return "US";
}
