import { handleChat } from '../server/chatHandler.mjs';

// Vercel-style serverless function. Set OPENROUTER_API_KEY (and optionally OPENROUTER_MODEL)
// in the hosting dashboard's environment variables.
export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'method_not_allowed' });
    return;
  }
  const ip = String(req.headers['x-forwarded-for'] ?? req.socket?.remoteAddress ?? '').split(',')[0].trim();
  const { status, json } = await handleChat(req.body, ip, {
    apiKey: process.env.OPENROUTER_API_KEY,
    model: process.env.OPENROUTER_MODEL,
  });
  res.status(status).json(json);
}
