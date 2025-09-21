import { PrismaClient } from "@prisma/client";

export type SearchFilters = {
  city?: string;
  district?: string;
  bedrooms?: number;
  minPrice?: number;
  maxPrice?: number;
  minArea?: number;
  maxArea?: number;
  handover?: "ready" | { before?: string; after?: string }; // ISO date strings
  amenities?: string[]; // keys inside project.amenities JSON if you use JSON
};

export type UnitWithProject = {
  id: number | string;
  title?: string | null;
  bedrooms?: number | null;
  bathrooms?: number | null;
  areaM2?: number | null;        // adjust if your schema is area_m2
  priceSar?: number | null;      // adjust if your schema is price_sar
  paymentPlan?: string | null;
  availabilityStatus?: string | null;
  project: {
    id: number | string;
    name?: string | null;
    city?: string | null;
    district?: string | null;
    handoverDate?: Date | null;
    amenities?: any | null;      // JSON
    salesOfficePhone?: string | null;
    lat?: number | null;
    lng?: number | null;
  };
};

function normalize(str?: string | null) {
  return (str || "").trim().toLowerCase();
}

function byRelevance(opts: {
  district?: string;
  city?: string;
  budgetTarget?: number;
}) {
  return (a: UnitWithProject, b: UnitWithProject) => {
    // 1) exact district match first
    const da =
      opts.district &&
      normalize(a.project.district) === normalize(opts.district)
        ? 0
        : 1;
    const db =
      opts.district &&
      normalize(b.project.district) === normalize(opts.district)
        ? 0
        : 1;
    if (da !== db) return da - db;

    // 2) same-city second
    const ca =
      opts.city && normalize(a.project.city) === normalize(opts.city) ? 0 : 1;
    const cb =
      opts.city && normalize(b.project.city) === normalize(opts.city) ? 0 : 1;
    if (ca !== cb) return ca - cb;

    // 3) closest to budget
    const ta = Math.abs(
      (a.priceSar ?? Number.MAX_SAFE_INTEGER) - (opts.budgetTarget ?? 0)
    );
    const tb = Math.abs(
      (b.priceSar ?? Number.MAX_SAFE_INTEGER) - (opts.budgetTarget ?? 0)
    );
    if (ta !== tb) return ta - tb;

    // 4) most recent handover (desc)
    const ha = a.project.handoverDate
      ? new Date(a.project.handoverDate).getTime()
      : 0;
    const hb = b.project.handoverDate
      ? new Date(b.project.handoverDate).getTime()
      : 0;
    return hb - ha;
  };
}

export async function findUnits(
  prisma: PrismaClient,
  filters: SearchFilters,
  limit = 20
): Promise<UnitWithProject[]> {
  const where: any = {
    availabilityStatus: { in: ["available", "Available"] }, // adjust to your enum
    project: {},
  };

  if (filters.city) where.project.city = { equals: filters.city, mode: "insensitive" };
  if (filters.district)
    where.project.district = { equals: filters.district, mode: "insensitive" };
  if (typeof filters.bedrooms === "number") where.bedrooms = filters.bedrooms;
  if (filters.minPrice || filters.maxPrice)
    where.priceSar = {
      gte: filters.minPrice ?? undefined,
      lte: filters.maxPrice ?? undefined,
    };
  if (filters.minArea || filters.maxArea)
    where.areaM2 = {
      gte: filters.minArea ?? undefined,
      lte: filters.maxArea ?? undefined,
    };
  if (filters.handover === "ready") {
    where.project.handoverDate = { lte: new Date() };
  } else if (filters.handover && (filters.handover.before || filters.handover.after)) {
    where.project.handoverDate = {
      lte: filters.handover.before ? new Date(filters.handover.before) : undefined,
      gte: filters.handover.after ? new Date(filters.handover.after) : undefined,
    };
  }
  // For amenities stored as JSON, you can filter loosely client-side after fetch.

  const raw = await prisma.unit.findMany({
    where,
    include: { project: true },
    take: limit,
  });

  // sort “by sales relevance”
  const budgetTarget =
    typeof filters.minPrice === "number" && typeof filters.maxPrice === "number"
      ? (filters.minPrice + filters.maxPrice) / 2
      : typeof filters.minPrice === "number"
      ? filters.minPrice
      : typeof filters.maxPrice === "number"
      ? filters.maxPrice
      : undefined;

  return (raw as any as UnitWithProject[]).sort(
    byRelevance({
      city: filters.city,
      district: filters.district,
      budgetTarget,
    })
  );
}

export async function findAlternatives(
  prisma: PrismaClient,
  base: SearchFilters
): Promise<{ label: string; items: UnitWithProject[] }[]> {
  const altSets: { label: string; q: SearchFilters }[] = [];
  const widen = (n?: number) => (typeof n === "number" ? Math.round(n * 0.2) : undefined);

  // A) relax bedrooms (e.g., 4 -> 3)
  if (typeof base.bedrooms === "number" && base.bedrooms > 1) {
    altSets.push({
      label: "Bedrooms -1 (same district)",
      q: { ...base, bedrooms: base.bedrooms - 1 },
    });
  }
  // B) widen budget ±20%
  if (typeof base.minPrice === "number" || typeof base.maxPrice === "number") {
    const deltaMin = widen(base.minPrice);
    const deltaMax = widen(base.maxPrice);
    altSets.push({
      label: "Budget ±20% (same district)",
      q: {
        ...base,
        minPrice:
          typeof base.minPrice === "number" ? base.minPrice - (deltaMin ?? 0) : undefined,
        maxPrice:
          typeof base.maxPrice === "number" ? (base.maxPrice + (deltaMax ?? 0)) : undefined,
      },
    });
  }
  // C) expand to same city (ignore district)
  if (base.city && base.district) {
    const { district, ...rest } = base;
    altSets.push({
      label: "Same city, any district",
      q: rest,
    });
  }

  const out: { label: string; items: UnitWithProject[] }[] = [];
  for (const alt of altSets) {
    const items = await findUnits(prisma, alt.q, 10);
    if (items.length) out.push({ label: alt.label, items });
  }
  return out;
}
