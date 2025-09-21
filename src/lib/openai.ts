import OpenAI from "openai";

export const openai = new OpenAI({
  apiKey: process.env.OPENAI_API_KEY!,
});

export async function askOpenAI(systemPrompt: string, userMessage: string): Promise<string> {
  try {
    const response = await openai.chat.completions.create({
      model: "gpt-4o-mini",
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: userMessage },
      ],
    });

    return response.choices[0].message?.content ?? "🤖 (no response)";
  } catch (err) {
    console.error("❌ OpenAI error:", err);
    return "⚠️ Sorry, I had trouble generating a response.";
  }
}
