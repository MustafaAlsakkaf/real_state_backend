import type { PrismaClient } from "@prisma/client";
import { findUnits, findAlternatives, type SearchFilters } from "./search.service";
import { openai } from "../lib/openai";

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

// --- Language detection ---
function detectLang(text: string): Lang {
  return /[\u0600-\u06FF]/.test(text) ? "ar" : "en";
}

// --- Get or create session ---
export function getSession(id: string): ChatState {
  if (!sessions.has(id)) {
    sessions.set(id, { id, lang: "en", history: [] });
  }
  return sessions.get(id)!;
}

// --- Multilingual filter extractor ---
function extractFilters(text: string, session: ChatState): void {
  const t = text.toLowerCase();

  let newCity: string | undefined;
  let newDistrict: string | undefined;

  // 🏙️ Cities
  if (t.includes("riyadh") || t.includes("الرياض")) newCity = "Riyadh";
  else if (t.includes("jeddah") || t.includes("جدة")) newCity = "Jeddah";
  else if (t.includes("dammam") || t.includes("الدمام")) newCity = "Dammam";

  // 📍 Districts (all of these belong to Riyadh)
  if (t.includes("malqa") || t.includes("الملقا")) newDistrict = "Al Malqa";
  else if (t.includes("hittin") || t.includes("حطين")) newDistrict = "Hittin";
  else if (t.includes("aziziyah") || t.includes("العزيزية")) newDistrict = "Aziziyah";

  // ✅ Apply city change (reset district if city changed)
  if (newCity && newCity !== session.city) {
    session.city = newCity;
    session.district = undefined;
  }

  // ✅ Apply district change (assume Riyadh if city not specified)
  if (newDistrict) {
    session.district = newDistrict;
    if (!newCity) {
      session.city = "Riyadh";
    }
  }

  // 💰 Price
  const priceMatchEn = t.match(/under\s*(\d+\.?\d*)m/i);
  if (priceMatchEn) session.maxPrice = parseFloat(priceMatchEn[1]) * 1_000_000;

  const priceMatchAr = t.match(/تحت\s*([\d\.]+)\s*مليون/);
  if (priceMatchAr) session.maxPrice = parseFloat(priceMatchAr[1]) * 1_000_000;

  // 🛏️ Bedrooms
  const brMatchEn = t.match(/(\d+)\s*br/i);
  if (brMatchEn) session.bedrooms = parseInt(brMatchEn[1], 10);

  const brMatchAr = t.match(/(\d+)\s*غرف/);
  if (brMatchAr) session.bedrooms = parseInt(brMatchAr[1], 10);
}

// --- Translation helper ---
function t(lang: Lang, key: string, vars: Record<string, any> = {}): string {
  const dict: Record<string, { en: string; ar: string }> = {
    noProperties: {
      en: `Sorry, no properties are available in ${vars.place || "this area"}.`,
      ar: `عذراً، لا توجد عقارات متاحة في ${vars.place || "هذه المنطقة"}.`,
    },
    found: {
      en: `Found ${vars.count} units in ${vars.place}:`,
      ar: `تم العثور على ${vars.count} وحدات في ${vars.place}:`,
    },
    noExact: {
      en: "No exact matches found. Here are some alternatives:",
      ar: "ما في نتائج مطابقة بالضبط. هذه بعض الخيارات البديلة:",
    },
  };
  return dict[key]?.[lang] || dict[key]?.en || key;
}

// --- Normalize DB units into frontend-friendly properties ---
function mapToProperty(units: any[], lang: Lang) {
  return units.map((u) => ({
    id: u.id,
    title: u.title,
    image: u.imageUrl || "/placeholder.jpg",
    price: u.priceSar ? `${u.priceSar.toLocaleString()} SAR` : "N/A",
    location: `${u.project?.district || ""}${u.project?.city ? ", " + u.project.city : ""}`,
    bedrooms: u.bedrooms ?? "-",
    bathrooms: u.bathrooms ?? "-",
    area: u.totalArea ? `${u.totalArea} m²` : "-",
  }));
}

// --- Main orchestrator ---
export async function handleUserMessage(
  session: ChatState,
  text: string,
  prisma: PrismaClient
): Promise<{ reply: string; properties: any[] }> {
  session.lang = detectLang(text);
  session.history.push({ role: "user", text });

  const lowerText = text.trim().toLowerCase();

  // --- 🖐️ Greeting / Small talk handler ---
  const greetings = ["hi", "hello", "hey", "مرحبا", "السلام عليكم"];
  if (greetings.includes(lowerText)) {
    const reply =
      session.lang === "ar"
        ? "مرحباً! كيف أقدر أساعدك في البحث عن عقار اليوم؟"
        : "Hello! How can I assist you with finding a property today?";
    session.history.push({ role: "assistant", text: reply });
    return { reply, properties: [] };
  }

  // --- Extract filters from user text ---
  extractFilters(text, session);

  const filters: SearchFilters = {
    city: session.city,
    district: session.district,
    bedrooms: session.bedrooms,
    minPrice: session.minPrice,
    maxPrice: session.maxPrice,
    minArea: session.minArea,
    maxArea: session.maxArea,
  };

  // --- 🛑 If no filters → prompt user ---
  const hasFilters =
    filters.city || filters.district || filters.bedrooms || filters.minPrice || filters.maxPrice;
  if (!hasFilters) {
    const reply =
      session.lang === "ar"
        ? "من فضلك حدد المنطقة أو عدد الغرف أو الميزانية اللي تناسبك."
        : "Please specify a city, district, bedrooms, or budget so I can find matching properties.";
    session.history.push({ role: "assistant", text: reply });
    return { reply, properties: [] };
  }

  // --- Query DB ---
  const units = await findUnits(prisma, filters);

  let dbResult: string;
  let properties: any[] = [];

  if (units.length > 0) {
    properties = mapToProperty(units, session.lang);
    dbResult =
      t(session.lang, "found", {
        count: units.length,
        place: filters.district || filters.city,
      }) +
      "\n" +
      units
        .map(
          (u) =>
            `- ${u.title} (${u.bedrooms ?? "?"} ${session.lang === "ar" ? "غرف" : "BR"}, ${u.totalArea ?? "?"} m²) ${session.lang === "ar" ? "بسعر" : "for"} ${u.priceSar} SAR ${session.lang === "ar" ? "في" : "in"} ${u.project?.district}`
        )
        .join("\n");
  } else {
    const alternatives = await findAlternatives(prisma, filters);
    properties = mapToProperty(alternatives, session.lang);
    dbResult =
      alternatives.length > 0
        ? `${t(session.lang, "noExact")}\n${alternatives
            .map(
              (u) =>
                `- ${u.title} (${u.bedrooms ?? "?"} ${session.lang === "ar" ? "غرف" : "BR"}) ${session.lang === "ar" ? "بسعر" : "for"} ${u.priceSar} SAR ${session.lang === "ar" ? "في" : "in"} ${u.project?.district}`
            )
            .join("\n")}`
        : t(session.lang, "noProperties", {
            place: filters.district || filters.city || (session.lang === "ar" ? "هذه المنطقة" : "this area"),
          });
  }

  console.log("📊 Filters:", filters);
  console.log("🏠 Units found:", units.length);
  console.log("💡 DB Result:\n", dbResult);

  // --- GPT rephrasing ---
  const completion = await openai.chat.completions.create({
    model: "gpt-4o-mini",
    messages: [
      {
        role: "system",
        content:
          session.lang === "ar"
            ? "أنت مساعد عقاري ذكي. أجب فقط بناءً على DB_RESULTS أدناه. إذا لم يكن هناك نتائج، اعتذر بلباقة. دائماً استخدم العربية."
            : "You are a smart real estate assistant. ONLY answer based on DB_RESULTS below. If no results, politely say so. Always use English.",
      },
      { role: "system", content: `DB_RESULTS:\n${dbResult}` },
      { role: "user", content: text },
    ],
  });

  const finalReply = completion.choices[0].message.content ?? dbResult;
  session.history.push({ role: "assistant", text: finalReply });

  return { reply: finalReply, properties };
}
