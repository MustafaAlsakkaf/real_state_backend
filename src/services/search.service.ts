import type { PrismaClient, Unit } from "@prisma/client";

export type SearchFilters = {
  city?: string;
  district?: string;
  bedrooms?: number;
  minPrice?: number;
  maxPrice?: number;
  minArea?: number;
  maxArea?: number;
  unitType?: string;
};

// --- Nearby districts mapping ---
const nearbyDistricts: Record<string, string[]> = {
  Hittin: ["Al Malqa", "Al Aqiq"],
  "Al Malqa": ["Hittin", "Al Aqiq"],
  Aziziyah: ["Al Manar", "Al Rawdah"],
};

// --- Main query (district overrides city) ---
export async function findUnits(
  prisma: PrismaClient,
  filters: SearchFilters
): Promise<(Unit & { project: any })[]> {
  return prisma.unit.findMany({
    where: {
      project: {
        district: filters.district || undefined,
        city: filters.district ? undefined : filters.city || undefined, // ✅ district > city
      },
      bedrooms: filters.bedrooms || undefined,
      unitType: filters.unitType || undefined,
      priceSar: {
        gte: filters.minPrice || undefined,
        lte: filters.maxPrice || undefined,
      },
      totalArea: {
        gte: filters.minArea || undefined,
        lte: filters.maxArea || undefined,
      },
      status: "available",
    },
    include: { project: true },
    take: 5,
  });
}

// --- Alternatives (district overrides city) ---
export async function findAlternatives(
  prisma: PrismaClient,
  filters: SearchFilters
): Promise<(Unit & { project: any })[]> {
  const districtFlex = filters.district
    ? { in: [filters.district, ...(nearbyDistricts[filters.district] || [])] }
    : undefined;

  const priceFlex =
    filters.maxPrice || filters.minPrice
      ? {
          gte: filters.minPrice ? filters.minPrice * 0.8 : undefined,
          lte: filters.maxPrice ? filters.maxPrice * 1.2 : undefined,
        }
      : undefined;

  const bedroomFlex = filters.bedrooms
    ? { in: [filters.bedrooms - 1, filters.bedrooms, filters.bedrooms + 1] }
    : undefined;

  return prisma.unit.findMany({
    where: {
      project: {
        district: districtFlex,
        city: districtFlex ? undefined : filters.city || undefined, // ✅ district > city
      },
      bedrooms: bedroomFlex,
      unitType: filters.unitType || undefined,
      priceSar: priceFlex,
      status: "available",
    },
    include: { project: true },
    orderBy: { priceSar: "asc" },
    take: 5,
  });
}
