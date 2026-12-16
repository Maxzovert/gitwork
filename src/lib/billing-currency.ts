/**
 * Regional billing: country → currency + fixed local plan/pack prices.
 * USD plans: Pro $8 / month or $90 / year, Plus $16 / month or $180 / year.
 * Other currencies keep their monthly prices. Yearly prices use the same
 * $90-per-$8 ratio, rounded to the nearest whole currency unit.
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

export type PlanBillingInterval = "month" | "year";

export type PlanCatalogId = "pro_30d" | "plus_30d" | "pro_365d" | "plus_365d";

type TierPrice = { month: number; year: number };

/** Plan prices in minor units (paise / cents) by currency and interval. */
export const PLAN_PRICES: Record<
  BillingCurrency,
  { pro: TierPrice; plus: TierPrice }
> = {
  inr: {
    pro: { month: 59_900, year: 673_900 }, // ₹599 / ₹6,739
    plus: { month: 129_900, year: 1_461_400 }, // ₹1,299 / ₹14,614
  },
  usd: {
    pro: { month: 800, year: 9_000 }, // $8 / $90
    plus: { month: 1_600, year: 18_000 }, // $16 / $180
  },
  eur: {
    pro: { month: 749, year: 8_400 }, // €7.49 / €84
    plus: { month: 1_499, year: 16_900 }, // €14.99 / €169
  },
  gbp: {
    pro: { month: 649, year: 7_300 }, // £6.49 / £73
    plus: { month: 1_299, year: 14_600 }, // £12.99 / £146
  },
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

export function planBillingInterval(productId: PlanCatalogId): PlanBillingInterval {
  return productId.endsWith("_365d") ? "year" : "month";
}

export function planAmountMinor(
  productId: PlanCatalogId,
  currency: BillingCurrency,
): number {
  const prices = PLAN_PRICES[currency];
  const tier = productId.startsWith("pro_") ? prices.pro : prices.plus;
  return planBillingInterval(productId) === "year" ? tier.year : tier.month;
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
  interval: PlanBillingInterval = "month",
): { priceLabel: string; cadence: string } {
  if (plan === "FREE") {
    return {
      priceLabel: formatMoney(0, currency),
      cadence: "forever",
    };
  }
  const tier =
    plan === "BASIC" ? PLAN_PRICES[currency].pro : PLAN_PRICES[currency].plus;
  const amount = interval === "year" ? tier.year : tier.month;
  return {
    priceLabel: formatMoney(amount, currency),
    cadence: interval === "year" ? "/ year" : "/ month",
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
