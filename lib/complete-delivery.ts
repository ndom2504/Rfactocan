import { getPaymentProvider } from "@/lib/payments/provider";
import { isStripeConfigured } from "@/lib/stripe";

export async function captureEscrowOnDelivery(input: {
  bookingId: string;
  paymentStatus: string | null | undefined;
}): Promise<{ ok: true } | { ok: false; error: "not_authorized" | "capture_failed" }> {
  if (!isStripeConfigured()) return { ok: true };
  const status = input.paymentStatus ?? null;
  if (status === "AUTHORIZED") {
    try {
      await getPaymentProvider().captureAndTransfer(input.bookingId);
      return { ok: true };
    } catch (error) {
      console.error("[complete-delivery]", error);
      return { ok: false, error: "capture_failed" };
    }
  }
  if (status && status !== "CAPTURED") {
    return { ok: false, error: "not_authorized" };
  }
  return { ok: true };
}
