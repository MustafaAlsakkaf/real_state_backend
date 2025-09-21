import { Request, Response } from "express";
import { prisma } from "../lib/prisma";

/** GET /api/faqs?projectId=&unitId= */
export const listFaqs = async (req: Request, res: Response) => {
  try {
    const { projectId, unitId } = req.query;

    const where: any = {};
    if (projectId) where.projectId = Number(projectId);
    if (unitId) where.unitId = Number(unitId);

    const faqs = await prisma.faq.findMany({
      where,
      orderBy: { id: "asc" },
    });

    res.json({ success: true, items: faqs });
  } catch (e) {
    res.status(500).json({ success: false, error: String(e) });
  }
};

/** GET /api/faqs/:id */
export const getFaqById = async (req: Request, res: Response) => {
  try {
    const id = Number(req.params.id);
    const faq = await prisma.faq.findUnique({ where: { id } });

    if (!faq) return res.status(404).json({ success: false, error: "Not found" });
    res.json({ success: true, faq });
  } catch (e) {
    res.status(500).json({ success: false, error: String(e) });
  }
};

/** POST /api/faqs */
export const createFaq = async (req: Request, res: Response) => {
  try {
    const { question, answer, tags, projectId, unitId } = req.body ?? {};

    const faq = await prisma.faq.create({
      data: {
        question,
        answer,
        tags: tags ?? [],
        projectId: projectId ? Number(projectId) : null,
        unitId: unitId ? Number(unitId) : null,
      },
    });

    res.status(201).json({ success: true, faq });
  } catch (e) {
    res.status(500).json({ success: false, error: String(e) });
  }
};

/** PUT /api/faqs/:id */
export const updateFaq = async (req: Request, res: Response) => {
  try {
    const id = Number(req.params.id);
    const { question, answer, tags } = req.body ?? {};

    const faq = await prisma.faq.update({
      where: { id },
      data: { question, answer, tags },
    });

    res.json({ success: true, faq });
  } catch (e) {
    res.status(500).json({ success: false, error: String(e) });
  }
};

/** DELETE /api/faqs/:id */
export const deleteFaq = async (req: Request, res: Response) => {
  try {
    const id = Number(req.params.id);

    await prisma.faq.delete({ where: { id } });
    res.json({ success: true });
  } catch (e) {
    res.status(500).json({ success: false, error: String(e) });
  }
};
