import express from 'express';
import { createServer as createViteServer } from 'vite';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';
import dotenv from 'dotenv';

dotenv.config();

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const PAYPAL_API_BASE = 'https://api-m.paypal.com';
const cleanEnvValue = (val?: string) => (val || '').trim().replace(/^["']|["']$/g, '');
const PAYPAL_CLIENT_ID =
  cleanEnvValue(process.env.PAYPAL_CLIENT_ID) ||
  cleanEnvValue(process.env.VITE_PAYPAL_CLIENT_ID) ||
  'BAAdigt4bbp-Pp8kCMnm0QRhv8r2mDsYYKutt5IceM2Pw8eqRIy4KaWDlaOsvGLIbOdlYNzvYB5zhuNTng';

const PLAN_PRICES_USD: Record<string, number> = {
  'Ringlatch Growth Plan - $299/mo': 299,
  'Ringlatch Scale Plan - $999/mo': 999,
  'Ringlatch White Label Agency - $1499/mo': 1499,
};

const PAYPAL_RATES: Record<string, number> = {
  USD: 1.0,
  EUR: 0.92,
  GBP: 0.79,
  CAD: 1.38,
  AUD: 1.52,
};

function getExpectedPayPalAmount(planName: string, currency: string): string | null {
  const baseUsd = PLAN_PRICES_USD[planName];
  const rate = PAYPAL_RATES[currency];
  if (!baseUsd || !rate) return null;
  if (currency === 'USD') return baseUsd.toFixed(2);
  return Math.round(baseUsd * rate).toFixed(2);
}

let cachedPayPalToken: { token: string; expiresAt: number } | null = null;

async function getPayPalAccessToken(): Promise<string> {
  const paypalSecret = cleanEnvValue(process.env.PAYPAL_CLIENT_SECRET);
  if (!paypalSecret) {
    throw new Error('PAYPAL_CLIENT_SECRET is not configured in server environment variables.');
  }
  if (cachedPayPalToken && Date.now() < cachedPayPalToken.expiresAt) {
    return cachedPayPalToken.token;
  }

  const authHeader = Buffer.from(`${PAYPAL_CLIENT_ID}:${paypalSecret}`).toString('base64');
  const tokenRes = await fetch(`${PAYPAL_API_BASE}/v1/oauth2/token`, {
    method: 'POST',
    headers: {
      Authorization: `Basic ${authHeader}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: 'grant_type=client_credentials',
  });
  if (!tokenRes.ok) {
    cachedPayPalToken = null;
    const errText = await tokenRes.text();
    throw new Error(`PayPal OAuth failed (${tokenRes.status}): ${errText}`);
  }
  const tokenData = (await tokenRes.json()) as { access_token?: string; expires_in?: number };
  if (!tokenData.access_token) {
    throw new Error('PayPal OAuth did not return an access token.');
  }
  const ttlMs = Math.max(60, (tokenData.expires_in || 300) - 60) * 1000;
  cachedPayPalToken = {
    token: tokenData.access_token,
    expiresAt: Date.now() + ttlMs,
  };
  return tokenData.access_token;
}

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

  // Authoritative server UTC timestamp for 24-hour trial tracking
  app.get('/api/server-time', (_req, res) => {
    const now = new Date();
    res.json({
      nowIso: now.toISOString(),
      nowMs: now.getTime(),
    });
  });

  // Check whether server-side PayPal REST OAuth credentials authenticate cleanly
  app.get('/api/paypal/status', async (_req, res) => {
    const hasSecret = Boolean(cleanEnvValue(process.env.PAYPAL_CLIENT_SECRET));
    if (!hasSecret) {
      res.json({ serverVerified: false });
      return;
    }
    try {
      await getPayPalAccessToken();
      res.json({ serverVerified: true });
    } catch {
      res.json({ serverVerified: false });
    }
  });

  // Server-side PayPal Order Creation (enforces Ringlatch catalog pricing & receipt descriptions)
  app.post('/api/paypal/create-order', async (req, res) => {
    try {
      const { planName, currency } = req.body || {};
      if (typeof planName !== 'string' || typeof currency !== 'string') {
        res.status(400).json({ error: 'Invalid planName or currency.' });
        return;
      }
      const expectedAmount = getExpectedPayPalAmount(planName, currency);
      if (!expectedAmount) {
        res.status(400).json({ error: 'Unsupported plan or PayPal currency.' });
        return;
      }

      const accessToken = await getPayPalAccessToken();
      const orderRes = await fetch(`${PAYPAL_API_BASE}/v2/checkout/orders`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          intent: 'CAPTURE',
          application_context: {
            brand_name: 'Ringlatch',
            shipping_preference: 'NO_SHIPPING',
          },
          purchase_units: [
            {
              description: planName,
              items: [
                {
                  name: planName,
                  description: `Ringlatch 24/7 AI Voice Receptionist & Lead Recovery (${planName})`,
                  quantity: '1',
                  unit_amount: {
                    currency_code: currency,
                    value: expectedAmount,
                  },
                  category: 'DIGITAL_GOODS',
                },
              ],
              amount: {
                currency_code: currency,
                value: expectedAmount,
                breakdown: {
                  item_total: {
                    currency_code: currency,
                    value: expectedAmount,
                  },
                },
              },
            },
          ],
        }),
      });

      const orderData = (await orderRes.json()) as { id?: string; message?: string };
      if (!orderRes.ok || !orderData.id) {
        res.status(502).json({ error: orderData.message || 'Failed to create PayPal order.' });
        return;
      }
      res.json({ id: orderData.id });
    } catch (error: any) {
      console.error('PayPal create-order error:', error);
      res.status(500).json({ error: error.message || 'PayPal order creation failed.' });
    }
  });

  // Server-side PayPal Order Capture & Verification
  app.post('/api/paypal/capture-order', async (req, res) => {
    try {
      const { orderId, planName, currency } = req.body || {};
      if (
        typeof orderId !== 'string' ||
        !/^[A-Z0-9]{10,40}$/i.test(orderId) ||
        typeof planName !== 'string' ||
        typeof currency !== 'string'
      ) {
        res.status(400).json({ error: 'Invalid PayPal order parameters.' });
        return;
      }

      const expectedAmount = getExpectedPayPalAmount(planName, currency);
      if (!expectedAmount) {
        res.status(400).json({ error: 'Unsupported plan or PayPal currency.' });
        return;
      }

      const accessToken = await getPayPalAccessToken();
      const captureRes = await fetch(
        `${PAYPAL_API_BASE}/v2/checkout/orders/${encodeURIComponent(orderId)}/capture`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${accessToken}`,
            'Content-Type': 'application/json',
          },
        }
      );

      const captureData = (await captureRes.json()) as any;
      if (!captureRes.ok || captureData.status !== 'COMPLETED') {
        res.status(402).json({
          error: captureData?.message || `PayPal capture failed with status: ${captureData?.status || 'UNKNOWN'}`,
        });
        return;
      }

      const captureAmount = captureData?.purchase_units?.[0]?.payments?.captures?.[0]?.amount;
      if (
        captureAmount &&
        (captureAmount.currency_code !== currency ||
          Number(captureAmount.value) < Number(expectedAmount) - 0.01)
      ) {
        res.status(400).json({ error: 'Captured PayPal amount or currency does not match selected plan.' });
        return;
      }

      res.json({ success: true, details: captureData });
    } catch (error: any) {
      console.error('PayPal capture-order error:', error);
      res.status(500).json({ error: error.message || 'PayPal capture verification failed.' });
    }
  });

  // API endpoint to test AI Voice / SMS Receptionist
  app.post('/api/ai/test-agent', async (req, res) => {
    try {
      const { businessName, industry, greetingScript, customerMessage } = req.body;

      const systemPrompt = `You are Ringlatch, an advanced 24/7 AI Voice Receptionist and Missed-Call SMS & WhatsApp Recovery agent for ${businessName || 'Apex Business'} (${industry || 'Professional Services'}).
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
    console.log(`Ringlatch server running at http://localhost:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
});
