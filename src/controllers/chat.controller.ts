import { Request, Response } from "express";
import { PrismaClient } from "@prisma/client";
import { askOpenAI } from "../lib/openai";

const prisma = new PrismaClient();

// ---- Strongly typed session state ----
interface ChatSession {
  bedrooms: number | null;
  city: string | null;
  unitType: string | null;
}

const sessions: Record<string, ChatSession> = {};

// ---- Helper type: one Unit including its Project ----
type UnitWithProject = Awaited<ReturnType<typeof prisma.unit.findMany>>[number];

// ---- Controller ----
export async function postChat(req: Request, res: Response) {
  try {
    const { message, sessionId = "default" } = req.body as {
      message: string;
      sessionId?: string;
    };

    // init session if not exists
    if (!sessions[sessionId]) {
      sessions[sessionId] = { bedrooms: null, city: null, unitType: null };
    }
    const ctx = sessions[sessionId];

    // --- 1. Small talk handling ---
    const smallTalkPatterns = [/\bhi\b/i, /\bhello\b/i, /\bhey\b/i, /\bthanks?\b/i];
    if (smallTalkPatterns.some((p) => p.test(message))) {
      const aiReply = await askOpenAI(
        "You are a friendly real estate assistant. Respond naturally to greetings.",
        message
      );
      return res.json({ reply: aiReply });
    }

    // --- 2. Extract filters from query ---
    const bedroomsMatch = message.match(/(\d+)\s*br|\b(\d+)\s*bed/i);
    const cityMatch = message.match(/riyadh|jeddah|dammam/i);
    const typeMatch = message.match(/apartment|villa|townhouse/i);

    if (bedroomsMatch) ctx.bedrooms = parseInt(bedroomsMatch[1] || bedroomsMatch[2]);
    if (cityMatch) ctx.city = cityMatch[0].toLowerCase();
    if (typeMatch) ctx.unitType = typeMatch[0].toLowerCase();

    // --- 3. Query DB ---
    const filters: Record<string, unknown> = {};
    if (ctx.bedrooms) filters.bedrooms = ctx.bedrooms;
    if (ctx.unitType) filters.unitType = { contains: ctx.unitType, mode: "insensitive" };

    let units: UnitWithProject[] = await prisma.unit.findMany({
      where: {
        ...filters,
        project: ctx.city
          ? { city: { contains: ctx.city, mode: "insensitive" } }
          : undefined,
      },
      include: { project: true },
    });

    // --- 4. Handle no matches → try alternatives ---
    if (units.length === 0 && ctx.bedrooms) {
      units = await prisma.unit.findMany({
        where: {
          project: ctx.city
            ? { city: { contains: ctx.city, mode: "insensitive" } }
            : undefined,
          ...(ctx.unitType && { unitType: { contains: ctx.unitType, mode: "insensitive" } }),
        },
        include: { project: true },
      });

      if (units.length > 0) {
        const listings = units.slice(0, 3).map((u) =>
          `🏠 ${u.title} — ${u.bedrooms}BR — ${u.totalArea || "?"} m² — ${
            u.priceSar?.toLocaleString() || "?"
          } SAR — ${u.project?.name} (${u.project?.city})`
        );

        const aiReply = await askOpenAI(
          "You are a smart real estate assistant.",
          `The user asked: "${message}", but no exact match found. Here are alternatives:\n${listings.join(
            "\n\n"
          )}\n\nSuggest them nicely.`
        );

        return res.json({ reply: aiReply });
      }
    }

    if (units.length === 0) {
      return res.json({
        reply: "❌ Sorry, no properties found. Would you like me to suggest nearby options?",
      });
    }

    // --- 5. Found matches → format results ---
    const listings = units.slice(0, 3).map((u) =>
      `🏠 ${u.title} — ${u.bedrooms}BR — ${u.totalArea || "?"} m² — ${
        u.priceSar?.toLocaleString() || "?"
      } SAR — ${u.project?.name} (${u.project?.city})`
    );

    const aiReply = await askOpenAI(
      "You are a smart and friendly real estate assistant. Be concise but natural.",
      `The user asked: "${message}". Here are the DB results:\n${listings.join(
        "\n\n"
      )}\n\nTurn this into a natural reply.`
    );

    return res.json({ reply: aiReply });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ reply: "⚠️ Server error" });
  }
}
