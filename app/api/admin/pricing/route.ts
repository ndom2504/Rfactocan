import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { DEFAULT_PRICING } from "@/lib/pricing-config";
import { loadPricingConfig, savePricingConfig } from "@/lib/pricing-store";

export async function GET() {
  const session = await getSessionUser();
  if (!session || session.role !== "ADMIN") {
    return NextResponse.json({ error: "Interdit" }, { status: 403 });
  }
  const config = await loadPricingConfig();
  return NextResponse.json({ config, defaults: DEFAULT_PRICING });
}

export async function PUT(request: Request) {
  const session = await getSessionUser();
  if (!session || session.role !== "ADMIN") {
    return NextResponse.json({ error: "Interdit" }, { status: 403 });
  }
  try {
    const body = (await request.json()) as { config?: unknown };
    const config = await savePricingConfig(body.config ?? body);
    return NextResponse.json({ config });
  } catch {
    return NextResponse.json({ error: "Configuration invalide" }, { status: 400 });
  }
}
