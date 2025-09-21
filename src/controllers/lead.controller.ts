import { Request, Response } from "express";
import { prisma } from "../lib/prisma";

/** POST /api/leads
 * body: { userName, phone, email?, selectedUnitId?, message? }
 */
export const createLead = async (req: Request, res: Response) => {
  try {
    const { userName, phone, email, selectedUnitId, message } = req.body ?? {};

    if (!userName || !phone) {
      return res.status(400).json({ success: false, error: "userName and phone are required" });
    }

    const lead = await prisma.lead.create({
      data: {
        userName,
        phone,
        email: email ?? null,
        message: message ?? null,
        selectedUnitId: selectedUnitId ? Number(selectedUnitId) : null,
      },
    });

    res.status(201).json({ success: true, lead });
  } catch (e) {
    res.status(500).json({ success: false, error: String(e) });
  }
};

/** GET /api/leads  (list all leads for admin/dev) */
export const listLeads = async (_req: Request, res: Response) => {
  try {
    const leads = await prisma.lead.findMany({
      include: {
        unit: {
          select: { id: true, title: true, project: { select: { id: true, name: true } } },
        },
      },
      orderBy: { createdAt: "desc" },
    });

    res.json({ success: true, items: leads });
  } catch (e) {
    res.status(500).json({ success: false, error: String(e) });
  }
};
