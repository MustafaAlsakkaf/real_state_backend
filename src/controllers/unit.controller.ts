import { Request, Response } from "express";
import { prisma } from "../lib/prisma";

// util صغير لحساب المسافة بالكيلومتر
const toRad = (v: number) => (v * Math.PI) / 180;
const haversineKm = (lat1: number, lng1: number, lat2: number, lng2: number) => {
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
};

/** GET /api/units
 * Query params:
 * - city, district
 * - bedroomsMin, bedroomsMax
 * - priceMin, priceMax
 * - availability (available|reserved|sold)
 * - unitType (Apartment, Villa, …)
 * - nearLat, nearLng, radiusKm
 */
export const listUnits = async (req: Request, res: Response) => {
  try {
    const {
      city, district, unitType, availability,
      bedroomsMin, bedroomsMax, priceMin, priceMax,
      nearLat, nearLng, radiusKm,
    } = req.query;

    const where: any = { project: {} };

    if (city) where.project.city = String(city);
    if (district) where.project.district = String(district);
    if (unitType) where.unitType = String(unitType);
    if (availability) where.availabilityStatus = String(availability);

    if (bedroomsMin) where.bedrooms = { ...(where.bedrooms || {}), gte: Number(bedroomsMin) };
    if (bedroomsMax) where.bedrooms = { ...(where.bedrooms || {}), lte: Number(bedroomsMax) };
    if (priceMin) where.priceSar = { ...(where.priceSar || {}), gte: Number(priceMin) };
    if (priceMax) where.priceSar = { ...(where.priceSar || {}), lte: Number(priceMax) };

    const needGeo = nearLat && nearLng && radiusKm;

    let units = await prisma.unit.findMany({
      where,
      include: {
        project: { select: { id: true, name: true, city: true, district: true, lat: true, lng: true } },
      },
      take: 200, // limit for safety
      orderBy: { id: "asc" },
    });

    if (needGeo) {
      const lat0 = Number(nearLat);
      const lng0 = Number(nearLng);
      const r = Number(radiusKm);

      units = units
        .map((u) => {
          if (!u.project?.lat || !u.project?.lng) return null;
          const d = haversineKm(lat0, lng0, Number(u.project.lat), Number(u.project.lng));
          return { ...u, distanceKm: Math.round(d * 10) / 10 };
        })
        .filter((u: any) => u && u.distanceKm <= r)
        .sort((a: any, b: any) => (a.distanceKm ?? 1e9) - (b.distanceKm ?? 1e9));
    }

    res.json({ success: true, items: units });
  } catch (e) {
    res.status(500).json({ success: false, error: String(e) });
  }
};

/** GET /api/units/:id */
export const getUnitById = async (req: Request, res: Response) => {
  try {
    const id = Number(req.params.id);
    const unit = await prisma.unit.findUnique({
      where: { id },
      include: { project: true, faqs: true },
    });

    if (!unit) return res.status(404).json({ success: false, error: "Not found" });
    res.json({ success: true, unit });
  } catch (e) {
    res.status(500).json({ success: false, error: String(e) });
  }
};
