import { prisma } from "@/lib/prisma";
import {
  DEFAULT_PRICING,
  mergePricingConfig,
  PRICING_SETTING_KEY,
  type PricingConfig,
} from "@/lib/pricing-config";

let cache: { at: number; config: PricingConfig } | null = null;
const TTL_MS = 30_000;

export async function loadPricingConfig(): Promise<PricingConfig> {
  if (cache && Date.now() - cache.at < TTL_MS) return cache.config;
  try {
    const row = await prisma.appSetting.findUnique({
      where: { key: PRICING_SETTING_KEY },
    });
    const config = row?.value
      ? mergePricingConfig(JSON.parse(row.value) as unknown)
      : DEFAULT_PRICING;
    cache = { at: Date.now(), config };
    return config;
  } catch {
    return DEFAULT_PRICING;
  }
}

export async function savePricingConfig(input: unknown): Promise<PricingConfig> {
  const config = mergePricingConfig(input);
  await prisma.appSetting.upsert({
    where: { key: PRICING_SETTING_KEY },
    create: { key: PRICING_SETTING_KEY, value: JSON.stringify(config) },
    update: { value: JSON.stringify(config) },
  });
  cache = { at: Date.now(), config };
  return config;
}
