import express from 'express';
import { createServer as createViteServer } from 'vite';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';
import dotenv from 'dotenv';

dotenv.config();

const __dirname = path.dirname(fileURLToPath(import.meta.url));

async function startServer() {
  const app = express();
  app.use(express.json());

  // Initialize Google Gen AI server-side client
  const ai = new GoogleGenAI({
    apiKey: process.env.GEMINI_API_KEY || '',
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });

  // API endpoint to test AI Voice / SMS Receptionist
  app.post('/api/ai/test-agent', async (req, res) => {
    try {
      const { businessName, industry, greetingScript, customerMessage, callType } = req.body;

      const systemPrompt = `You are VoxaDesk AI, an advanced 24/7 AI Voice Receptionist and Missed-Call SMS Recovery agent for ${businessName || 'Apex Business'} (${industry || 'Professional Services'}).
Your goal is to politely greet the caller, understand their needs, qualify their budget/intent, answer inquiries based on company guidelines, and secure a calendar appointment or confirm an instant SMS follow-up.
Greeting script to emulate: "${greetingScript || 'Thank you for calling. How can we assist you today?'}"
Respond naturally, helpfully, and professionally. After your response, provide a JSON block with:
{
  "aiReply": "...",
  "leadScore": "Hot" | "Warm" | "Cold",
  "intentSummary": "...",
  "estimatedValue": 1200,
  "appointmentBooked": true | false,
  "recommendedAction": "..."
}`;

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: customerMessage || 'Hello, I missed your call earlier. I need an urgent service appointment for this week.',
        config: {
          systemInstruction: systemPrompt,
          responseMimeType: 'application/json',
        },
      });

      const text = response.text || '{}';
      let parsedData;
      try {
        parsedData = JSON.parse(text);
      } catch {
        parsedData = {
          aiReply: text,
          leadScore: 'Hot',
          intentSummary: customerMessage || 'Inquiry received',
          estimatedValue: 1200,
          appointmentBooked: true,
          recommendedAction: 'Instant SMS sent and calendar invite dispatched.',
        };
      }

      res.json({ success: true, ...parsedData });
    } catch (error: any) {
      console.error('Gemini API Error:', error);
      res.status(500).json({
        success: false,
        error: error.message || 'Failed to generate AI response from Gemini API.',
      });
    }
  });

  // Vite middleware for development or static build serving for production
  const isProduction = process.env.NODE_ENV === 'production';
  if (isProduction) {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  const port = Number(process.env.PORT) || 3000;
  app.listen(port, '0.0.0.0', () => {
    console.log(`VoxaDesk AI server running at http://localhost:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
});
