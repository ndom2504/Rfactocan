import type { ComponentType } from "react";
import { StaticRoutePreview } from "@/components/static-route-preview";
import { canUseNativeMapbox } from "@/lib/native-mapbox";
import type { RouteStop } from "@/lib/route-geo";

type Props = {
  from: RouteStop;
  to: RouteStop;
  coordinates?: [number, number][];
  live?: { lng: number; lat: number } | null;
};

type NativeMapComponent = ComponentType<Props>;

let nativeMap: NativeMapComponent | null | undefined;

function loadNativeInteractiveRouteMap(): NativeMapComponent | null {
  if (nativeMap !== undefined) return nativeMap;
  if (!canUseNativeMapbox()) {
    nativeMap = null;
    return null;
  }
  try {
    nativeMap = require("./native-interactive-route-map")
      .NativeInteractiveRouteMap as NativeMapComponent;
  } catch {
    nativeMap = null;
  }
  return nativeMap;
}

/**
 * Expo Go / unlinked binaries: static Mapbox preview (no @rnmapbox/maps).
 * Dev client / EAS: native MapView, loaded only after RNMBXModule is present.
 */
export function InteractiveRouteMap(props: Props) {
  const Native = loadNativeInteractiveRouteMap();
  if (Native) {
    return <Native {...props} />;
  }
  return (
    <StaticRoutePreview from={props.from} to={props.to} live={props.live} />
  );
}
