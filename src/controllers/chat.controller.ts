import { Request, Response } from "express";
import { PrismaClient } from "@prisma/client";
import { getSession, handleUserMessage } from "../services/chat.orchestrator";

const prisma = new PrismaClient();

export const postChat = async (req: Request, res: Response) => {
  try {
    const { sessionId, message } = req.body;
    if (!sessionId || !message) {
      return res.status(400).json({ error: "sessionId and message are required" });
    }

    const session = getSession(sessionId);
    const { reply, properties } = await handleUserMessage(session, message, prisma);

    res.json({ reply, session, properties }); // 🔹 now consistent
  } catch (err) {
    console.error("❌ Chat error:", err);
    res.status(500).json({ error: "Failed to process message" });
  }
};
