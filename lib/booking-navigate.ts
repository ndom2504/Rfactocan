import type { RoutePath, RouteStop } from "@/lib/route-geo";
import { parseRouteFromText } from "@/lib/route-geo";

export type NavigatePhase = "pickup" | "dropoff";

export type NavigateCopy = {
  instruction: string;
  hint: string;
  confirmLabel: string;
  confirmStatus: "HANDED_OVER" | "IN_TRANSIT" | "DELIVERED";
};

export function navigatePhase(status: string): NavigatePhase | null {
  if (status === "ACCEPTED") return "pickup";
  if (status === "HANDED_OVER" || status === "IN_TRANSIT") return "dropoff";
  return null;
}

export function googleMapsDirUrl(input: {
  dest: { lat: number; lng: number };
  origin?: { lat: number; lng: number } | null;
}) {
  const params = new URLSearchParams({
    api: "1",
    destination: `${input.dest.lat},${input.dest.lng}`,
    travelmode: "driving",
  });
  if (
    input.origin &&
    Number.isFinite(input.origin.lat) &&
    Number.isFinite(input.origin.lng)
  ) {
    params.set("origin", `${input.origin.lat},${input.origin.lng}`);
  }
  return `https://www.google.com/maps/dir/?${params.toString()}`;
}

export function navigateCopy(input: {
  phase: NavigatePhase;
  status: string;
  destination: string;
  isSeat?: boolean;
  locale?: "fr" | "en";
}): NavigateCopy {
  const en = input.locale === "en";
  const dest = input.destination;
  if (input.phase === "pickup") {
    return {
      instruction: en
        ? input.isSeat
          ? "Pick up the passenger"
          : "Pick up the parcel"
        : input.isSeat
          ? "Récupérer le passager"
          : "Récupérer le colis",
      hint: en
        ? `Drive to ${dest}. Confirm once you have it.`
        : `Rendez-vous à ${dest}. Confirmez une fois le colis en main.`,
      confirmLabel: en
        ? "I have arrived — parcel picked up"
        : "Arrivé — colis récupéré",
      confirmStatus: "HANDED_OVER",
    };
  }
  if (input.status === "HANDED_OVER") {
    return {
      instruction: en ? "Deliver the parcel" : "Livrer le colis",
      hint: en
        ? `Next: ${dest}. Open the route, then confirm on arrival.`
        : `Prochaine étape : ${dest}. Ouvrez l’itinéraire, puis confirmez à l’arrivée.`,
      confirmLabel: en ? "Start delivery route" : "Aller à l’adresse de livraison",
      confirmStatus: "IN_TRANSIT",
    };
  }
  return {
    instruction: en ? "Deliver the parcel" : "Livrer le colis",
    hint: en
      ? `Hand it over at ${dest}, then confirm delivery.`
      : `Remettez le colis à ${dest}, puis confirmez la livraison.`,
    confirmLabel: en
      ? "I have arrived — parcel delivered"
      : "Arrivé — colis livré",
    confirmStatus: "DELIVERED",
  };
}

export function pickRouteStops(input: {
  requestNotes?: string | null;
  tripNotes?: string | null;
  fromCity: string;
  fromCountry: string;
  toCity: string;
  toCountry: string;
}): { pickup: RouteStop | null; dropoff: RouteStop | null; route: RoutePath | null } {
  const route =
    parseRouteFromText(input.requestNotes) ??
    parseRouteFromText(input.tripNotes);
  if (route) {
    return { pickup: route.from, dropoff: route.to, route };
  }
  return { pickup: null, dropoff: null, route: null };
}

export function cityFallbackStop(
  city: string,
  country: string
): { query: string; country: string } {
  const c = city.trim();
  const cc = (country || "CA").trim().toUpperCase().slice(0, 2);
  return { query: cc ? `${c}, ${cc}` : c, country: cc };
}

export function parseOrigin(
  lngRaw: string | null,
  latRaw: string | null
): { lng: number; lat: number } | null {
  const lng = Number(lngRaw);
  const lat = Number(latRaw);
  if (
    !Number.isFinite(lng) ||
    !Number.isFinite(lat) ||
    Math.abs(lat) > 90 ||
    Math.abs(lng) > 180 ||
    (lat === 0 && lng === 0)
  ) {
    return null;
  }
  return { lng, lat };
}
