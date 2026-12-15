import "dotenv/config";
import express from "express";
import type { Request, Response, NextFunction } from "express";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { GoogleGenAI } from "@google/genai";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.HOST || "0.0.0.0";
const MAX_TEXT_LENGTH = 3500;
const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX_REQUESTS = 15;

const VALID_LANGUAGES = new Set(["fr", "en"]);
const VALID_VOICES = new Set(["male", "female", "dialogue"]);

// Dedicated v1beta audio client initialized strictly on the server
const apiKey = process.env.GEMINI_API_KEY?.trim() || "";
const audioAi = apiKey
  ? new GoogleGenAI({
      apiKey,
      apiVersion: "v1beta",
      httpOptions: {
        headers: {
          "User-Agent": "aistudio-build",
        },
      },
    })
  : null;

interface RateLimitEntry {
  timestamps: number[];
}

const ipRateLimits = new Map<string, RateLimitEntry>();

function getClientIp(req: Request): string {
  const forwarded = req.headers["x-forwarded-for"];
  if (typeof forwarded === "string" && forwarded.trim().length > 0) {
    return forwarded.split(",")[0].trim();
  }
  return req.ip || req.socket.remoteAddress || "unknown";
}

function ttsRateLimiter(req: Request, res: Response, next: NextFunction): void {
  const ip = getClientIp(req);
  const now = Date.now();
  const windowStart = now - RATE_LIMIT_WINDOW_MS;

  if (ipRateLimits.size > 1000) {
    for (const [key, entry] of ipRateLimits.entries()) {
      const fresh = entry.timestamps.filter((t) => t > windowStart);
      if (fresh.length === 0) {
        ipRateLimits.delete(key);
      } else {
        entry.timestamps = fresh;
      }
    }
  }

  const existing = ipRateLimits.get(ip) ?? { timestamps: [] };
  const recent = existing.timestamps.filter((t) => t > windowStart);

  if (recent.length >= RATE_LIMIT_MAX_REQUESTS) {
    const oldestInWindow = recent[0] ?? now;
    const retryAfterSeconds = Math.max(
      1,
      Math.ceil((oldestInWindow + RATE_LIMIT_WINDOW_MS - now) / 1000)
    );
    res.setHeader("Retry-After", String(retryAfterSeconds));
    res.status(429).json({
      error: `Rate limit exceeded (${RATE_LIMIT_MAX_REQUESTS} requests per minute per IP). Retry in ${retryAfterSeconds}s.`,
      code: "RATE_LIMIT_EXCEEDED",
      retryAfterSeconds,
      fallbackRecommended: true,
    });
    return;
  }

  recent.push(now);
  ipRateLimits.set(ip, { timestamps: recent });
  next();
}

interface DialogueTurn {
  speaker: "male" | "female";
  text: string;
}

function parseDialogueFromText(rawText: string, language: "fr" | "en"): DialogueTurn[] {
  const lines = rawText
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  const turns: DialogueTurn[] = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const maleMatch = line.match(/^(?:\[?(?:homme|marc|male|marcus)\]?\s*:)\s*(.+)$/i);
    const femaleMatch = line.match(/^(?:\[?(?:femme|claire|female)\]?\s*:)\s*(.+)$/i);

    if (maleMatch && maleMatch[1]) {
      turns.push({ speaker: "male", text: maleMatch[1].trim() });
    } else if (femaleMatch && femaleMatch[1]) {
      turns.push({ speaker: "female", text: femaleMatch[1].trim() });
    } else {
      turns.push({
        speaker: i % 2 === 0 ? "male" : "female",
        text: line,
      });
    }
  }

  if (turns.length === 1) {
    // Ensure multi-speaker model receives a true dialogue when only one block is supplied
    const intro =
      language === "fr"
        ? "Voici la synthèse structurée demandée."
        : "Here is the structured summary requested.";
    turns.unshift({
      speaker: turns[0].speaker === "male" ? "female" : "male",
      text: intro,
    });
  }

  return turns;
}

async function createServer(): Promise<void> {
  const app = express();
  app.set("trust proxy", 1);
  app.disable("x-powered-by");

  app.use(express.json({ limit: "64kb" }));

  // Permanently removed legacy OTP download endpoint (404)
  app.all(
    ["/api/download/otp", "/api/download/otp/{*path}", "/api/otp-download", "/api/otp-download/{*path}"],
    (_req: Request, res: Response) => {
      res.status(404).json({
        error:
          "Legacy temporary OTP download endpoint permanently removed (404). Replaced by offline cryptographic .lic activation, import/export, and instant revocation.",
        code: "LEGACY_OTP_REMOVED",
        status: 404,
      });
    }
  );

  app.get("/api/tts/status", (_req: Request, res: Response) => {
    res.json({
      serverTtsAvailable: Boolean(audioAi),
      maxTextLength: MAX_TEXT_LENGTH,
      rateLimitMax: RATE_LIMIT_MAX_REQUESTS,
      rateLimitWindowSeconds: Math.round(RATE_LIMIT_WINDOW_MS / 1000),
      supportedLanguages: ["fr", "en"],
      supportedVoices: ["male", "female", "dialogue"],
      legacyOtpRemoved: true,
    });
  });

  app.post("/api/tts/synthesize", ttsRateLimiter, async (req: Request, res: Response) => {
    const body = req.body as Record<string, unknown> | undefined;
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      res.status(400).json({
        error: "Invalid JSON request body.",
        code: "VALIDATION_ERROR",
      });
      return;
    }

    const language = typeof body.language === "string" ? body.language.trim().toLowerCase() : "";
    const voiceType = typeof body.voiceType === "string" ? body.voiceType.trim().toLowerCase() : "";
    const rawText = typeof body.text === "string" ? body.text.trim() : "";

    if (!VALID_LANGUAGES.has(language)) {
      res.status(400).json({
        error: "Unsupported language. Allowed values: 'fr', 'en'.",
        code: "INVALID_LANGUAGE",
      });
      return;
    }

    if (!VALID_VOICES.has(voiceType)) {
      res.status(400).json({
        error: "Unsupported voiceType. Allowed values: 'male', 'female', 'dialogue'.",
        code: "INVALID_VOICE_TYPE",
      });
      return;
    }

    let dialogueTurns: DialogueTurn[] = [];
    if (voiceType === "dialogue" && Array.isArray(body.dialogueTurns)) {
      if (body.dialogueTurns.length === 0 || body.dialogueTurns.length > 24) {
        res.status(400).json({
          error: "dialogueTurns must contain between 1 and 24 turns.",
          code: "INVALID_TEXT_SIZE",
        });
        return;
      }

      let totalChars = 0;
      for (const item of body.dialogueTurns) {
        if (
          !item ||
          typeof item !== "object" ||
          (item as { speaker?: unknown }).speaker !== "male" &&
          (item as { speaker?: unknown }).speaker !== "female"
        ) {
          res.status(400).json({
            error: "Each dialogue turn must specify speaker 'male' or 'female'.",
            code: "INVALID_VOICE_TYPE",
          });
          return;
        }
        const turnText =
          typeof (item as { text?: unknown }).text === "string"
            ? (item as { text: string }).text.trim()
            : "";
        if (!turnText) {
          res.status(400).json({
            error: "Dialogue turns must not be empty.",
            code: "INVALID_TEXT_SIZE",
          });
          return;
        }
        totalChars += turnText.length;
        dialogueTurns.push({
          speaker: (item as { speaker: "male" | "female" }).speaker,
          text: turnText,
        });
      }

      if (totalChars < 2 || totalChars > MAX_TEXT_LENGTH) {
        res.status(400).json({
          error: `Total dialogue length must be between 2 and ${MAX_TEXT_LENGTH} characters.`,
          code: "INVALID_TEXT_SIZE",
        });
        return;
      }
    } else {
      if (rawText.length < 2 || rawText.length > MAX_TEXT_LENGTH) {
        res.status(400).json({
          error: `Text length must be between 2 and ${MAX_TEXT_LENGTH} characters (received ${rawText.length}).`,
          code: "INVALID_TEXT_SIZE",
        });
        return;
      }
      if (voiceType === "dialogue") {
        dialogueTurns = parseDialogueFromText(rawText, language as "fr" | "en");
      }
    }

    if (!audioAi) {
      res.status(503).json({
        error: "Server TTS API key is not configured; switching to local browser speech synthesis.",
        code: "TTS_KEY_UNAVAILABLE",
        fallbackRecommended: true,
      });
      return;
    }

    try {
      const langCode = language === "fr" ? "fr-FR" : "en-US";

      if (voiceType === "dialogue") {
        const maleSpeakerName = language === "fr" ? "Marc" : "Marcus";
        const femaleSpeakerName = "Claire";
        const maleStyle =
          language === "fr"
            ? "Voix masculine claire, naturelle et posée, rythme éditorial français"
            : "Clear, natural, articulate male co-host voice";
        const femaleStyle =
          language === "fr"
            ? "Voix féminine chaleureuse, précise et posée, français académique"
            : "Warm, articulate, precise female academic host voice";

        const inputBlocks = dialogueTurns.map((turn) => {
          const speakerName = turn.speaker === "male" ? maleSpeakerName : femaleSpeakerName;
          return {
            type: "text" as const,
            text: `${speakerName}: ${turn.text}`,
            annotations: [
              {
                type: "speech_metadata" as const,
                speaker: speakerName,
                style: turn.speaker === "male" ? maleStyle : femaleStyle,
              },
            ],
          };
        });

        const interaction = await audioAi.interactions.create({
          model: "gemini-3.8-flash-tts",
          input: inputBlocks,
          response_format: { type: "audio" },
          generation_config: {
            speech_config: {
              speakers: [
                { speaker: maleSpeakerName, voice: "Charon" },
                { speaker: femaleSpeakerName, voice: "Kore" },
              ],
            },
          },
          store: false,
        });

        const audio = interaction.output_audio;
        if (!audio?.data) {
          res.status(502).json({
            error: "Upstream TTS response did not include audio payload.",
            code: "TTS_EMPTY_RESPONSE",
            fallbackRecommended: true,
          });
          return;
        }

        res.json({
          audioBase64: audio.data,
          mimeType: audio.mime_type || "audio/wav",
          model: "gemini-3.8-flash-tts",
          language,
          voiceType,
        });
        return;
      }

      const selectedVoice = voiceType === "male" ? "Charon" : "Kore";
      const stylePrompt =
        language === "fr"
          ? voiceType === "male"
            ? "Voix masculine claire, posée et professionnelle, diction française naturelle"
            : "Voix féminine claire, posée et expressive, diction française naturelle"
          : voiceType === "male"
            ? "Clear, composed, authoritative academic male narrator"
            : "Clear, articulate, composed academic female narrator";

      const interaction = await audioAi.interactions.create({
        model: "gemini-3.8-flash-lite-tts",
        input: [
          {
            type: "text",
            text: rawText,
            annotations: [
              {
                type: "speech_metadata",
                style: stylePrompt,
              },
            ],
          },
        ],
        response_format: { type: "audio" },
        generation_config: {
          speech_config: [
            {
              language: langCode,
              voice: selectedVoice,
            },
          ],
        },
        store: false,
      });

      const audio = interaction.output_audio;
      if (!audio?.data) {
        res.status(502).json({
          error: "Upstream TTS response did not include audio payload.",
          code: "TTS_EMPTY_RESPONSE",
          fallbackRecommended: true,
        });
        return;
      }

      res.json({
        audioBase64: audio.data,
        mimeType: audio.mime_type || "audio/wav",
        model: "gemini-3.8-flash-lite-tts",
        language,
        voiceType,
      });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "Unknown TTS error";
      console.error("[TTS] Upstream error:", message);
      res.status(502).json({
        error: "Unable to synthesize audio on server; browser fallback recommended.",
        code: "TTS_UPSTREAM_ERROR",
        fallbackRecommended: true,
      });
    }
  });

  // Catch-all for unknown /api routes so they always return JSON 404
  app.all("/api/{*path}", (_req: Request, res: Response) => {
    res.status(404).json({
      error: "API route not found.",
      code: "NOT_FOUND",
    });
  });

  if (process.env.NODE_ENV !== "production") {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const candidateDist = process.env.EDUSWATT_DIST_DIR
      ? path.resolve(process.env.EDUSWATT_DIST_DIR)
      : fs.existsSync(path.resolve(__dirname, "dist"))
        ? path.resolve(__dirname, "dist")
        : path.resolve(__dirname, "..", "dist");

    app.use(express.static(candidateDist));
    app.get("/{*path}", (_req: Request, res: Response) => {
      res.sendFile(path.join(candidateDist, "index.html"));
    });
  }

  app.listen(PORT, HOST, () => {
    console.log(`EduSwatt AuDIO-Video server listening on http://${HOST}:${PORT}`);
  });
}

createServer().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
