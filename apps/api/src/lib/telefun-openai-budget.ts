import { readEffectivePricing } from "./ai-pricing-lookup";
import { createAdminClient } from "./supabase";

// Code defaults bypass the Monitoring PUT guard. Check the complete job
// before paying for its first step, including the fixed report model.
export async function hasTelefunPricing(...models: string[]): Promise<boolean> {
  const admin = createAdminClient();
  try {
    const prices = await Promise.all(
      [...new Set(models)].map((model) => readEffectivePricing(admin, model)),
    );
    return prices.every(
      (price) =>
        (price?.input_price_usd_per_million ?? 0) > 0 &&
        (price?.output_price_usd_per_million ?? 0) > 0,
    );
  } catch {
    return false;
  }
}

export const TELEFUN_PRICING_ERROR =
  "Harga model Telefun belum tersedia. Periksa pengaturan harga di Monitoring.";
