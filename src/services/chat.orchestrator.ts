import { z } from "zod";
import type { PrismaClient } from "@prisma/client";
import { findUnits, findAlternatives, type SearchFilters } from "./search.service";
import {openai} from "../lib/openai";

type Lang = "ar" | "en";

export type ChatState = {
  id: string;
  lang: Lang;
  greeted?: boolean;
  history: { role: "user" | "assistant"; text: string }[];
  purpose?: "living" | "investment";
  city?: string;
  district?: string;
  bedrooms?: number;
  minPrice?: number;
  maxPrice?: number;
  handover?: "ready" | { before?: string; after?: string };
  payMethod?: "cash" | "financing";
  minArea?: number;
  maxArea?: number;
  amenities?: string[];
};

const sessions = new Map<string, ChatState>();

const CHAT_MODEL = "gpt-4o-mini";

// --- Helpers ---
function detectLang(text: string): Lang {
  return /[\u0600-\u06FF]/.test(text) ? "ar" : "en";
}

function t(lang: Lang, key: string): string {
  const dict: Record<string, Record<Lang, string>> = {
    greet: {
      ar: "أهلاً وسهلاً 👋 أنا مستشارك العقاري الذكي. خلّيني أفهم طلبك خطوة بخطوة.",
      en: "Hi 👋 I’m your smart real-estate advisor. Let’s tailor this step by step.",
    },
    ask_location: {
      ar: "وين تفضّل الموقع؟ المدينة والحي (مثلاً: الرياض - الملقا).",
      en: "Which location do you prefer? City and district (e.g., Riyadh – Al Malqa).",
    },
    ask_bedrooms: {
      ar: "كم عدد الغرف اللي تحتاجها؟",
      en: "How many bedrooms do you need?",
    },
    ask_budget: {
      ar: "كم ميزانيتك التقريبية؟ اذكر حد أدنى وأقصى إذا تقدر (مثلاً 900k–1.2M).",
      en: "What’s your approximate budget? Share a min & max if possible (e.g., 900k–1.2M).",
    },
    ask_handover: {
      ar: "تفضّل جاهز الآن ولا تسليم مستقبلي؟",
      en: "Do you prefer ready now or future handover?",
    },
    searching: {
      ar: "لحظة أبحث لك عن أفضل الخيارات…",
      en: "Give me a sec while I search the best matches…",
    },
    no_exact: {
      ar: "ما لقيت مطابق 100٪، لكن عندي بدائل قريبة من طلبك:",
      en: "I couldn’t find an exact match, but I have alternatives close to your needs:",
    },
  };
  return dict[key]?.[lang] ?? "";
}

function mustGateFilled(s: ChatState): boolean {
  return (
    (!!s.city || !!s.district) &&
    typeof s.bedrooms === "number" &&
    (typeof s.minPrice === "number" || typeof s.maxPrice === "number")
  );
}

const PrefsSchema = z.object({
  purpose: z.enum(["living", "investment"]).optional(),
  city: z.string().optional(),
  district: z.string().optional(),
  bedrooms: z.number().int().positive().optional(),
  minPrice: z.number().int().positive().optional(),
  maxPrice: z.number().int().positive().optional(),
  handover: z
    .union([
      z.literal("ready"),
      z.object({ before: z.string().optional(), after: z.string().optional() }),
    ])
    .optional(),
  payMethod: z.enum(["cash", "financing"]).optional(),
  minArea: z.number().int().positive().optional(),
  maxArea: z.number().int().positive().optional(),
  amenities: z.array(z.string()).optional(),
});

// --- Preference extraction with history ---
async function extractPreferences(history: { role: "user" | "assistant"; text: string }[]) {
  const sys = [
    "You extract structured real-estate preferences from the conversation.",
    "Return ONLY JSON with keys: purpose, city, district, bedrooms, minPrice, maxPrice, handover, payMethod, minArea, maxArea, amenities.",
    "If unknown, omit.",
  ].join(" ");

  const resp = await openai.chat.completions.create({
    model: CHAT_MODEL,
    messages: [
      { role: "system", content: sys },
      ...history.map((m) => ({ role: m.role, content: m.text })),
    ],
    temperature: 0.2,
    response_format: { type: "json_object" },
  });

  let obj: any = {};
  try {
    obj = JSON.parse(resp.choices[0]?.message?.content || "{}");
  } catch {
    obj = {};
  }

  const parsed = PrefsSchema.safeParse(obj);
  return parsed.success ? parsed.data : {};
}

// --- Advisory summary ---
async function summarizeResults(lang: Lang, filters: SearchFilters, results: any[]) {
  const sys = `
You are a real-estate sales advisor. Summarize results for the customer.
Language: ${lang === "ar" ? "Arabic" : "English"}.
- Friendly confirmation
- Recommend the best match
- Mention one advantage and one drawback
- End with CTA (see more / talk to sales)
`;
  const resp = await openai.chat.completions.create({
    model: CHAT_MODEL,
    messages: [
      { role: "system", content: sys },
      { role: "user", content: JSON.stringify({ filters, results: results.slice(0, 3) }) },
    ],
    temperature: 0.6,
  });
  return resp.choices[0]?.message?.content || "";
}

// --- Orchestrator ---
export async function handleUserMessage(
  prisma: PrismaClient,
  sessionId: string,
  userText: string
): Promise<{ reply: string; state: ChatState }> {
  // init session
  let s = sessions.get(sessionId);
  if (!s) {
    s = { id: sessionId, lang: detectLang(userText), greeted: false, history: [] };
    sessions.set(sessionId, s);
  }

  // add to history
  s.history.push({ role: "user", text: userText });

  // greet once
  if (!s.greeted) {
    s.greeted = true;
    return { reply: t(s.lang, "greet"), state: s };
  }

  // extract prefs from full history
  const extracted = await extractPreferences(s.history);
  for (const [k, v] of Object.entries(extracted)) {
    if (v !== undefined) (s as any)[k] = v;
  }
  sessions.set(sessionId, s);

  // ask missing info
  if (!mustGateFilled(s)) {
    if (!s.city && !s.district) return { reply: t(s.lang, "ask_location"), state: s };
    if (s.bedrooms === undefined) return { reply: t(s.lang, "ask_bedrooms"), state: s };
    if (s.minPrice === undefined && s.maxPrice === undefined)
      return { reply: t(s.lang, "ask_budget"), state: s };
    if (!s.handover) return { reply: t(s.lang, "ask_handover"), state: s };
  }

  // search
  const filters: SearchFilters = {
    city: s.city,
    district: s.district,
    bedrooms: s.bedrooms,
    minPrice: s.minPrice,
    maxPrice: s.maxPrice,
    handover: s.handover,
  };

  const results = await findUnits(prisma, filters, 10);
  if (results.length) {
    const summary = await summarizeResults(s.lang, filters, results);
    s.history.push({ role: "assistant", text: summary });
    return { reply: summary, state: s };
  }

  // alternatives
  const alts = await findAlternatives(prisma, filters);
  if (alts.length) {
    const altList = alts
      .map(
        (a) =>
          `${s.lang === "ar" ? "خيار" : "Option"} (${a.label}):\n` +
          a.items.slice(0, 2).map((u) => `- ${u.title} — ${u.priceSar} SAR`).join("\n")
      )
      .join("\n\n");
    const reply = `${t(s.lang, "no_exact")}\n\n${altList}`;
    s.history.push({ role: "assistant", text: reply });
    return { reply, state: s };
  }

  const fallback =
    s.lang === "ar"
      ? "ما عندي مطابق الآن. تحب أوسع نطاق البحث أكثر أو أعدّل الميزانية؟"
      : "No exact match. Want me to widen the search or adjust budget?";
  s.history.push({ role: "assistant", text: fallback });
  return { reply: fallback, state: s };
}
