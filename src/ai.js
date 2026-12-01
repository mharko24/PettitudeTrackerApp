require('dotenv').config();

const express = require('express');
const multer = require('multer');
const { asyncHandler, methodNotAllowed } = require('./auth');

const router = express.Router();
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024, files: 1 },
});

const apiKey = process.env.GEMINI_API_KEY;
const model = process.env.GEMINI_MODEL || 'gemini-2.0-flash';

function asText(value, fallback) {
  return typeof value === 'string' && value.trim() ? value.trim() : fallback;
}

function asList(value) {
  if (Array.isArray(value)) {
    return value
      .filter((item) => typeof item === 'string' && item.trim())
      .map((item) => item.trim());
  }
  if (typeof value === 'string' && value.trim()) {
    return value
      .split(/[\n,;]+/)
      .map((item) => item.trim())
      .filter(Boolean);
  }
  return [];
}

function clampScore(value, fallback, min, max) {
  const number = Number(value);
  if (!Number.isFinite(number)) return fallback;
  return Math.min(max, Math.max(min, Math.round(number)));
}

function clampConfidence(value, fallback) {
  const number = Number(value);
  if (!Number.isFinite(number)) return fallback;
  return Math.min(1, Math.max(0, Math.round(number * 100) / 100));
}

function parseModelJson(text) {
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  try {
    return JSON.parse(text.slice(start, end + 1));
  } catch {
    return null;
  }
}

async function callGemini(kind, file, context) {
  if (!apiKey) return null;

  const prompt =
    kind === 'behavior'
      ? `Analyze this pet photo for mood and behavior. Context: ${JSON.stringify(context)}. Return only JSON with keys: mood (short lowercase label), moodScore (1-10 number), confidence (0-1 number), summary (string), signals (string array), recommendations (string array), warnings (string array). Be cautious and do not diagnose medical conditions.`
      : `Analyze this pet food package or label photo. Context: ${JSON.stringify(context)}. Return only JSON with keys: productName (string), foodScore (1-10 number), riskLevel (low|medium|high), ingredients (string array), summary (string), warnings (string array), recommendations (string array). If text is unreadable, say unknown and keep warnings.`;

  const response = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(30000),
      body: JSON.stringify({
        contents: [
          {
            parts: [
              { text: prompt },
              {
                inline_data: {
                  mime_type: file.mimetype || 'image/jpeg',
                  data: file.buffer.toString('base64'),
                },
              },
            ],
          },
        ],
        generationConfig: {
          temperature: 0.2,
          responseMimeType: 'application/json',
        },
      }),
    },
  );

  if (!response.ok) {
    throw new Error(`AI provider returned ${response.status}`);
  }

  const payload = await response.json();
  const text = (payload.candidates || [])
    .flatMap((candidate) => (candidate.content && candidate.content.parts) || [])
    .map((part) => part.text || '')
    .join('');
  return parseModelJson(text);
}

async function callGeminiChat(message, context, history) {
  if (!apiKey) return null;

  const transcript = history
    .slice(-8)
    .map((turn) =>
      `${turn.role === 'assistant' ? 'Assistant' : 'Owner'}: ${turn.content}`,
    )
    .join('\n');
  const prompt = `You are the Pettitude pet-care assistant. Give short, cautious, practical guidance and tell the owner to consult a veterinarian for medical concerns. Pet: ${context.petName || 'unknown'}.\n${transcript}\nOwner: ${message}\nAssistant:`;

  const response = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(30000),
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: { temperature: 0.4, maxOutputTokens: 512 },
      }),
    },
  );

  if (!response.ok) {
    throw new Error(`AI provider returned ${response.status}`);
  }

  const payload = await response.json();
  const text = (payload.candidates || [])
    .flatMap((candidate) => (candidate.content && candidate.content.parts) || [])
    .map((part) => part.text || '')
    .join('')
    .trim();
  return text || null;
}

function normalizeBehavior(raw, source, fallbackNote) {
  const result = {
    source,
    summary: asText(raw.summary, 'Behavioral signals were reviewed from the photo.'),
    signals: asList(raw.signals),
    recommendations: asList(raw.recommendations),
    warnings: asList(raw.warnings),
  };
  if (fallbackNote) result.note = fallbackNote;

  return {
    mood: asText(raw.mood, 'relaxed').toLowerCase(),
    moodScore: clampScore(raw.moodScore, 6, 1, 10),
    confidence: clampConfidence(raw.confidence, 0.6),
    result,
  };
}

function normalizeFood(raw, source, fallbackNote) {
  const risk = asText(raw.riskLevel, 'medium').toLowerCase();
  const result = {
    source,
    ingredients: asList(raw.ingredients),
    summary: asText(raw.summary, 'Food label details were reviewed from the photo.'),
    warnings: asList(raw.warnings),
    recommendations: asList(raw.recommendations),
  };
  if (fallbackNote) result.note = fallbackNote;

  return {
    productName: asText(raw.productName, 'Analyzed food package'),
    foodScore: clampScore(raw.foodScore, 6, 1, 10),
    riskLevel: ['low', 'medium', 'high'].includes(risk) ? risk : 'medium',
    result,
  };
}

function requireImage(req) {
  if (!req.file) {
    const error = new Error('An image file is required');
    error.status = 400;
    throw error;
  }
}

router.post(
  '/ai/analyze-behavior',
  upload.single('file'),
  asyncHandler(async (req, res) => {
    requireImage(req);
    const context = {
      petName: asText(req.body.petName, ''),
      notes: asText(req.body.notes, ''),
    };

    let analyzed = null;
    try {
      analyzed = await callGemini('behavior', req.file, context);
    } catch (error) {
      console.error(`Behavior AI request failed: ${error.message}`);
    }

    res.json(
      analyzed
        ? normalizeBehavior(analyzed, 'ai')
        : normalizeBehavior(
            {
              mood: 'calm',
              moodScore: 6,
              confidence: 0.55,
              summary: 'Demo behavior assessment based on the uploaded photo.',
              signals: ['Relaxed posture', 'Normal alertness'],
              recommendations: ['Continue regular exercise', 'Record any repeated behavior changes'],
              warnings: ['Demo result only; confirm concerns with a veterinarian.'],
            },
            'demo',
            'AI provider unavailable; using a local demo result.',
          ),
    );
  }),
);

router.post(
  '/ai/analyze-food',
  upload.single('file'),
  asyncHandler(async (req, res) => {
    requireImage(req);
    const context = {
      petName: asText(req.body.petName, ''),
      notes: asText(req.body.notes, ''),
      productHint: asText(req.body.productHint, ''),
    };

    let analyzed = null;
    try {
      analyzed = await callGemini('food', req.file, context);
    } catch (error) {
      console.error(`Food AI request failed: ${error.message}`);
    }

    res.json(
      analyzed
        ? normalizeFood(analyzed, 'ai')
        : normalizeFood(
            {
              productName: context.productHint || 'Analyzed food package',
              foodScore: 6,
              riskLevel: 'medium',
              ingredients: [],
              summary: 'Demo food-label assessment based on the uploaded photo.',
              warnings: ['Demo result only; check the label and ask a veterinarian for dietary advice.'],
              recommendations: ['Verify ingredient list', 'Introduce new foods gradually'],
            },
            'demo',
            'AI provider unavailable; using a local demo result.',
          ),
    );
  }),
);

router.post(
  '/ai/chat',
  asyncHandler(async (req, res) => {
    const message = asText(req.body.message || req.body.question, '');
    if (!message) {
      const error = new Error('A message is required');
      error.status = 400;
      throw error;
    }

    const context = { petName: asText(req.body.petName, '') };
    const history = Array.isArray(req.body.history)
      ? req.body.history
          .map((turn) => ({
            role: turn && turn.role === 'assistant' ? 'assistant' : 'user',
            content: asText(turn && turn.content, ''),
          }))
          .filter((turn) => turn.content)
          .slice(-8)
      : [];

    let answer = null;
    try {
      answer = await callGeminiChat(message, context, history);
    } catch (error) {
      console.error(`Chat AI request failed: ${error.message}`);
    }

    res.json(
      answer
        ? { answer, source: 'ai' }
        : {
            answer: `Demo answer: set GEMINI_API_KEY on the backend to enable live AI. For now, keep your ${context.petName || 'pet'}'s routine consistent and ask a veterinarian about medical concerns.`,
            source: 'demo',
          },
    );
  }),
);

router.all('/ai/analyze-behavior', methodNotAllowed('POST'));
router.all('/ai/analyze-food', methodNotAllowed('POST'));
router.all('/ai/chat', methodNotAllowed('POST'));

module.exports = { router };
