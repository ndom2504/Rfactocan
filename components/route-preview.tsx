import { mapsPreviewPath, type RoutePath } from "@/lib/route-geo";

export function RoutePreview({ route }: { route: RoutePath }) {
  return (
    <div className="space-y-2">
      <p className="text-sm leading-relaxed text-[var(--foreground)]">
        {route.from.address} → {route.to.address}
      </p>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={mapsPreviewPath(route)}
        alt=""
        className="h-56 w-full rounded-xl border border-[var(--border)] object-cover sm:h-72"
      />
      {route.distanceKm != null && route.durationMin != null ? (
        <p className="text-sm text-[var(--muted)]">
          {route.distanceKm} km · environ {route.durationMin} min
        </p>
      ) : null}
    </div>
  );
}
