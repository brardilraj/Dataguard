// app/api/validate/route.ts
import { NextRequest, NextResponse } from 'next/server';
import { GoogleGenerativeAI } from '@google/generative-ai';

const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY || '');

export async function POST(req: NextRequest) {
  try {
    const { rows, fields } = await req.json();

    if (!process.env.GEMINI_API_KEY || process.env.GEMINI_API_KEY === 'your_gemini_api_key_here') {
      return NextResponse.json({ error: 'Gemini API key not configured' }, { status: 503 });
    }

    if (!rows || rows.length === 0) {
      return NextResponse.json({ insights: [] });
    }

    // We only send flagged rows to Gemini — max 30 to respect token limits
    const sample = rows.slice(0, 30);

    const model = genAI.getGenerativeModel({ model: 'gemini-1.5-flash' });

    const prompt = `You are a senior data analyst reviewing transaction data for an e-commerce CRM.

Here are ${sample.length} rows that were flagged by rule-based validation.
Fields in dataset: ${fields.join(', ')}

Rows (JSON):
${JSON.stringify(sample, null, 2)}

For each row, provide ONE concise AI insight (max 15 words) that adds value BEYOND the rule-based errors already flagged — e.g. suspicious patterns, business-logic anomalies, or data quality suggestions a rule engine wouldn't catch.

Respond ONLY with a valid JSON array in this exact format, no markdown:
[
  { "rowIndex": <number>, "insight": "<string>" },
  ...
]

Rules:
- Only include rows where you have a meaningful, non-obvious insight
- Do not repeat what the rule engine already caught
- Focus on business logic: unusual amounts, suspicious patterns, inconsistent product/price combos, potential test data, etc.
- If a row looks fine, skip it
- Max 20 items in your response`;

    const result = await model.generateContent(prompt);
    const text = result.response.text().trim();

    // Parse JSON safely
    let insights: Array<{ rowIndex: number; insight: string }> = [];
    try {
      const clean = text.replace(/```json\n?/g, '').replace(/```\n?/g, '').trim();
      insights = JSON.parse(clean);
    } catch {
      // If parsing fails, return empty insights gracefully
      insights = [];
    }

    return NextResponse.json({ insights });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'AI validation failed';
    // Return graceful degradation — app works without AI
    return NextResponse.json({ insights: [], error: message }, { status: 200 });
  }
}
