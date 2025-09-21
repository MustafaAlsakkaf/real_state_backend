import { Request, Response } from "express";
import { prisma } from "../lib/prisma";

export const getProjects = async (req: Request, res: Response) => {
  try {
    const { city } = req.query;

    const projects = await prisma.project.findMany({
      where: city ? { city: String(city) } : undefined,
      include: { developer: true, _count: { select: { units: true } } },
    });

    res.json({ success: true, items: projects });
  } catch (e) {
    res.status(500).json({ success: false, error: String(e) });
  }
};

export const getProjectById = async (req: Request, res: Response) => {
  try {
    const id = Number(req.params.id);
    const project = await prisma.project.findUnique({
      where: { id },
      include: { units: true, developer: true, faqs: true },
    });
    if (!project) return res.status(404).json({ success: false, error: "Not found" });
    res.json({ success: true, project });
  } catch (e) {
    res.status(500).json({ success: false, error: String(e) });
  }
};
