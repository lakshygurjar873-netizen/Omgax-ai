import { GoogleGenAI } from '@google/genai';

export async function runGemini4NeonDemo(
  promptText: string = 'Explain how a neural network learns, in three short steps a 12 year old would get.'
) {
  const apiKey = process.env.GEMINI_API_KEY || process.env.VITE_GEMINI_API_KEY || '';
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured in server environment.');
  }

  const ai = new GoogleGenAI({ apiKey });
  try {
    const interaction = await ai.interactions.create({
      model: 'gemini-4-neon',
      input: promptText,
    });

    return {
      output: (interaction as any).output_text || (interaction as any).outputText || '',
      model: 'gemini-4-neon',
      fallbackUsed: false,
    };
  } catch (neonErr: unknown) {
    const msg = neonErr instanceof Error ? neonErr.message : String(neonErr);
    if (/429|quota|rate limit|not found|unsupported/i.test(msg)) {
      const candidates = ['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite-preview'];
      let lastFallbackErr = msg;
      for (const fallbackModel of candidates) {
        try {
          const fallback = await ai.models.generateContent({
            model: fallbackModel,
            contents: promptText,
          });
          return {
            output: fallback.text || '',
            model: fallbackModel,
            attemptedModel: 'gemini-4-neon',
            fallbackUsed: true,
            fallbackReason: msg.slice(0, 180),
          };
        } catch (err) {
          lastFallbackErr = err instanceof Error ? err.message : String(err);
        }
      }
      throw new Error(lastFallbackErr);
    }
    throw neonErr;
  }
}
