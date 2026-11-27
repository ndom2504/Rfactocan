export const PRICING_SETTING_KEY = "pricing.v1";

export type CourseBand = {
  /** Inclusive upper bound in km. Omit on the last band. */
  upToKm?: number;
  perKm: number;
};

export type ParcelCategory = {
  id: "small" | "medium" | "large";
  label: string;
  maxKg: number;
  baseCad: number;
  perKmCad: number;
};

export type PricingConfig = {
  version: 1;
  course: {
    /** Bump when the default Course grid changes; merge upgrades older stored JSON. */
    gridVersion: number;
    bands: CourseBand[];
    partnerShare: number;
    rfactoShare: number;
    bookingFeeCad: number;
    maxSeats: number;
    /**
     * Optional per-seat cap on driver net (CAD). Null = disabled.
     * Must be legally validated before use (Québec cost-sharing vs commercial).
     */
    maxDriverEarnsCadPerSeat: number | null;
  };
  parcel: {
    categories: ParcelCategory[];
    partnerShare: number;
    rfactoShare: number;
    extrasCad: {
      pickup: number;
      homeDelivery: number;
      urgent: number;
    };
    forbiddenKeywords: string[];
  };
};

export const DEFAULT_PRICING: PricingConfig = {
  version: 1,
  course: {
    gridVersion: 2,
    bands: [
      { upToKm: 100, perKm: 0.13 },
      { upToKm: 250, perKm: 0.11 },
      { perKm: 0.09 },
    ],
    partnerShare: 0.93,
    rfactoShare: 0.07,
    bookingFeeCad: 0,
    maxSeats: 8,
    maxDriverEarnsCadPerSeat: null,
  },
  parcel: {
    categories: [
      {
        id: "small",
        label: "Petit colis",
        maxKg: 2,
        baseCad: 1,
        perKmCad: 0.02,
      },
      {
        id: "medium",
        label: "Colis moyen",
        maxKg: 5,
        baseCad: 2,
        perKmCad: 0.03,
      },
      {
        id: "large",
        label: "Grand colis",
        maxKg: 10,
        baseCad: 3,
        perKmCad: 0.04,
      },
    ],
    partnerShare: 0.88,
    rfactoShare: 0.12,
    extrasCad: { pickup: 0, homeDelivery: 0, urgent: 0 },
    forbiddenKeywords: [
      "explosif",
      "arme",
      "munition",
      "drogue",
      "animal vivant",
    ],
  },
};

function num(value: unknown, fallback: number) {
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : fallback;
}

export function mergePricingConfig(raw: unknown): PricingConfig {
  const src = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const course = (src.course ?? {}) as Record<string, unknown>;
  const parcel = (src.parcel ?? {}) as Record<string, unknown>;
  const extras = (parcel.extrasCad ?? {}) as Record<string, unknown>;
  const bandsIn = Array.isArray(course.bands) ? course.bands : DEFAULT_PRICING.course.bands;
  const catsIn = Array.isArray(parcel.categories)
    ? parcel.categories
    : DEFAULT_PRICING.parcel.categories;

  const bands: CourseBand[] = bandsIn
    .map((row) => {
      const r = row as CourseBand;
      const perKm = num(r.perKm, NaN);
      if (!Number.isFinite(perKm) || perKm < 0) return null;
      const upToKm =
        r.upToKm == null ? undefined : num(r.upToKm, NaN);
      if (upToKm != null && (!Number.isFinite(upToKm) || upToKm <= 0)) return null;
      return upToKm == null ? { perKm } : { upToKm, perKm };
    })
    .filter((row): row is CourseBand => Boolean(row));

  const categories: ParcelCategory[] = catsIn
    .map((row) => {
      const r = row as ParcelCategory;
      const id = r.id;
      if (id !== "small" && id !== "medium" && id !== "large") return null;
      return {
        id,
        label: String(r.label || id),
        maxKg: num(r.maxKg, 0),
        baseCad: num(r.baseCad, 0),
        perKmCad: num(r.perKmCad, 0),
      };
    })
    .filter((row): row is ParcelCategory => row != null && row.maxKg > 0);

  const partnerCourse = num(course.partnerShare, DEFAULT_PRICING.course.partnerShare);
  const rfactoCourse = num(course.rfactoShare, DEFAULT_PRICING.course.rfactoShare);
  const partnerParcel = num(parcel.partnerShare, DEFAULT_PRICING.parcel.partnerShare);
  const rfactoParcel = num(parcel.rfactoShare, DEFAULT_PRICING.parcel.rfactoShare);
  const storedGrid = num(course.gridVersion, 0);
  const upgradeCourseGrid = storedGrid < DEFAULT_PRICING.course.gridVersion;
  const capRaw = course.maxDriverEarnsCadPerSeat;
  const cap =
    capRaw == null || capRaw === ""
      ? null
      : Math.max(0, num(capRaw, NaN));

  return {
    version: 1,
    course: {
      gridVersion: DEFAULT_PRICING.course.gridVersion,
      bands: upgradeCourseGrid
        ? DEFAULT_PRICING.course.bands
        : bands.length
          ? bands
          : DEFAULT_PRICING.course.bands,
      partnerShare: partnerCourse,
      rfactoShare: rfactoCourse,
      bookingFeeCad: upgradeCourseGrid
        ? DEFAULT_PRICING.course.bookingFeeCad
        : Math.max(0, num(course.bookingFeeCad, DEFAULT_PRICING.course.bookingFeeCad)),
      maxSeats: Math.min(8, Math.max(1, Math.round(num(course.maxSeats, 8)))),
      maxDriverEarnsCadPerSeat:
        cap == null || !Number.isFinite(cap) || cap === 0 ? null : cap,
    },
    parcel: {
      categories: categories.length ? categories : DEFAULT_PRICING.parcel.categories,
      partnerShare: partnerParcel,
      rfactoShare: rfactoParcel,
      extrasCad: {
        pickup: Math.max(0, num(extras.pickup, 0)),
        homeDelivery: Math.max(0, num(extras.homeDelivery, 0)),
        urgent: Math.max(0, num(extras.urgent, 0)),
      },
      forbiddenKeywords: Array.isArray(parcel.forbiddenKeywords)
        ? parcel.forbiddenKeywords.map((k) => String(k).trim()).filter(Boolean)
        : DEFAULT_PRICING.parcel.forbiddenKeywords,
    },
  };
}
