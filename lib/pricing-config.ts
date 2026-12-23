export const PRICING_SETTING_KEY = "pricing.v1";

export type CourseBand = {
  /** Inclusive upper bound in km. Omit on the last band. */
  upToKm?: number;
  perKm: number;
};

export type ParcelCategoryId =
  | "small"
  | "medium"
  | "large"
  | "xl"
  | "heavy"
  | "bulk"
  | "pallet"
  | "freight";

export type ParcelFormula = {
  handlingCad: number;
  weightCoeff: number;
  weightExp: number;
  perKmCad: number;
  massKmKg: number;
  maxKg: number;
};

export type ParcelCategory = {
  id: ParcelCategoryId;
  label: string;
  maxKg: number;
  baseCad: number;
  perKmCad: number;
  perKgCad: number;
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
    /** Bump when the default colis grid changes; merge upgrades older stored JSON. */
    gridVersion: number;
    /**
     * CAD = handling + weightCoeff * kg^weightExp + perKm * km * (1 + kg / massKmKg)
     * Distance and mass always increase the total (no inversion).
     */
    formula: ParcelFormula;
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
    gridVersion: 4,
    formula: {
      handlingCad: 1.75,
      weightCoeff: 0.9,
      weightExp: 0.65,
      perKmCad: 0.05,
      massKmKg: 120,
      maxKg: 1000,
    },
    categories: [
      {
        id: "small",
        label: "Petit colis",
        maxKg: 2,
        baseCad: 5,
        perKmCad: 0.12,
        perKgCad: 0.5,
      },
      {
        id: "medium",
        label: "Colis moyen",
        maxKg: 5,
        baseCad: 7,
        perKmCad: 0.14,
        perKgCad: 0.55,
      },
      {
        id: "large",
        label: "Grand colis",
        maxKg: 10,
        baseCad: 9,
        perKmCad: 0.16,
        perKgCad: 0.6,
      },
      {
        id: "xl",
        label: "Colis volumineux",
        maxKg: 25,
        baseCad: 16,
        perKmCad: 0.2,
        perKgCad: 0.7,
      },
      {
        id: "heavy",
        label: "Colis lourd",
        maxKg: 50,
        baseCad: 28,
        perKmCad: 0.26,
        perKgCad: 0.8,
      },
      {
        id: "bulk",
        label: "Gros colis",
        maxKg: 100,
        baseCad: 45,
        perKmCad: 0.32,
        perKgCad: 0.9,
      },
      {
        id: "pallet",
        label: "Palette",
        maxKg: 250,
        baseCad: 70,
        perKmCad: 0.38,
        perKgCad: 0.7,
      },
      {
        id: "freight",
        label: "Fret léger",
        maxKg: 1000,
        baseCad: 110,
        perKmCad: 0.45,
        perKgCad: 0.55,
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

  const formulaIn = (parcel.formula ?? {}) as Record<string, unknown>;
  const formula: ParcelFormula = {
    handlingCad: Math.max(
      0,
      num(formulaIn.handlingCad, DEFAULT_PRICING.parcel.formula.handlingCad)
    ),
    weightCoeff: Math.max(
      0,
      num(formulaIn.weightCoeff, DEFAULT_PRICING.parcel.formula.weightCoeff)
    ),
    weightExp: Math.min(
      1.2,
      Math.max(
        0.3,
        num(formulaIn.weightExp, DEFAULT_PRICING.parcel.formula.weightExp)
      )
    ),
    perKmCad: Math.max(
      0,
      num(formulaIn.perKmCad, DEFAULT_PRICING.parcel.formula.perKmCad)
    ),
    massKmKg: Math.max(
      1,
      num(formulaIn.massKmKg, DEFAULT_PRICING.parcel.formula.massKmKg)
    ),
    maxKg: Math.min(
      1000,
      Math.max(
        1,
        num(formulaIn.maxKg, DEFAULT_PRICING.parcel.formula.maxKg)
      )
    ),
  };
  const categoryIds: ParcelCategoryId[] = [
    "small",
    "medium",
    "large",
    "xl",
    "heavy",
    "bulk",
    "pallet",
    "freight",
  ];
  const categories: ParcelCategory[] = catsIn
    .map((row) => {
      const r = row as ParcelCategory;
      const id = r.id;
      if (!categoryIds.includes(id)) return null;
      return {
        id,
        label: String(r.label || id),
        maxKg: num(r.maxKg, 0),
        baseCad: num(r.baseCad, 0),
        perKmCad: num(r.perKmCad, 0),
        perKgCad: num(r.perKgCad, 0),
      };
    })
    .filter((row): row is ParcelCategory => row != null && row.maxKg > 0);

  const partnerCourse = num(course.partnerShare, DEFAULT_PRICING.course.partnerShare);
  const rfactoCourse = num(course.rfactoShare, DEFAULT_PRICING.course.rfactoShare);
  const partnerParcel = num(parcel.partnerShare, DEFAULT_PRICING.parcel.partnerShare);
  const rfactoParcel = num(parcel.rfactoShare, DEFAULT_PRICING.parcel.rfactoShare);
  const storedGrid = num(course.gridVersion, 0);
  const upgradeCourseGrid = storedGrid < DEFAULT_PRICING.course.gridVersion;
  const storedParcelGrid = num(parcel.gridVersion, 0);
  const upgradeParcelGrid =
    storedParcelGrid < DEFAULT_PRICING.parcel.gridVersion;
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
      gridVersion: DEFAULT_PRICING.parcel.gridVersion,
      formula: upgradeParcelGrid ? DEFAULT_PRICING.parcel.formula : formula,
      categories: upgradeParcelGrid
        ? DEFAULT_PRICING.parcel.categories
        : categories.length
          ? categories
          : DEFAULT_PRICING.parcel.categories,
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
