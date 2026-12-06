import "dotenv/config";
import express from "express";
import http from "http";
import path from "path";
import { fileURLToPath } from "url";
import { WebSocketServer, WebSocket } from "ws";
import {
  GoogleGenAI,
  LiveServerMessage,
  Modality,
  ThinkingLevel,
  Type,
} from "@google/genai";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;

function getAiClient() {
  return new GoogleGenAI({
    apiKey: process.env.GEMINI_API_KEY,
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });
}

// Live API, gemini-3.5-transcribe, and Gemini 3.8 TTS require v1beta on @google/genai >= 3.0.0
function getV1BetaAiClient() {
  return new GoogleGenAI({
    apiKey: process.env.GEMINI_API_KEY,
    apiVersion: "v1beta",
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });
}

const v1BetaAi = getV1BetaAiClient();

function extractErrorText(err: unknown): string {
  if (err instanceof Error) return err.message;
  if (typeof err === "string") return err;
  if (err && typeof err === "object") {
    const obj = err as Record<string, unknown>;
    if (typeof obj.message === "string") return obj.message;
    if (obj.error && typeof obj.error === "object") {
      const inner = obj.error as Record<string, unknown>;
      if (typeof inner.message === "string") return inner.message;
    }
    try {
      return JSON.stringify(err);
    } catch {
      return "Erreur inconnue";
    }
  }
  return String(err);
}

function formatGeminiError(err: unknown): { status: number; message: string; code?: string } {
  const raw = extractErrorText(err);
  const statusMatch = raw.match(/\b(400|401|403|404|429|500|503)\b/);
  const status = statusMatch ? Number(statusMatch[1]) : 500;

  if (raw.includes("PERMISSION_DENIED") || raw.includes("API_KEY_INVALID") || status === 403) {
    return {
      status: 403,
      code: "PERMISSION_DENIED",
      message:
        "Accès refusé par l'API Gemini. Vérifiez la clé API (ou sélectionnez une clé facturable pour la vidéo) dans Settings > Secrets.",
    };
  }
  if (raw.includes("RESOURCE_EXHAUSTED") || status === 429) {
    return {
      status: 429,
      code: "RESOURCE_EXHAUSTED",
      message:
        "Quota atteint ou modèle réservé à une clé API payante. Activez une clé facturable dans Settings > Secrets.",
    };
  }
  return {
    status,
    message: raw || "Erreur lors de la communication avec Gemini.",
  };
}

function isTransientGeminiError(err: unknown): boolean {
  const raw = extractErrorText(err);
  return (
    raw.includes("503") ||
    raw.includes("500") ||
    raw.includes("429") ||
    raw.includes("UNAVAILABLE") ||
    raw.includes("RESOURCE_EXHAUSTED") ||
    raw.includes("ECONNRESET") ||
    raw.includes("ETIMEDOUT") ||
    raw.includes("fetch failed")
  );
}

async function withRetry<T>(
  fn: () => Promise<T>,
  maxRetries = 1,
  baseDelayMs = 600
): Promise<T> {
  let lastErr: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      if (attempt < maxRetries && isTransientGeminiError(err)) {
        await new Promise((r) => setTimeout(r, baseDelayMs * (attempt + 1)));
        continue;
      }
      throw err;
    }
  }
  throw lastErr;
}

function normalizeAudioMimeType(mimeType?: string, fileName?: string): string {
  const lower = (mimeType || "").toLowerCase().split(";")[0].trim();
  const ext = (fileName || "").toLowerCase().split(".").pop() || "";

  if (lower === "audio/x-m4a" || lower === "audio/m4a" || lower === "video/mp4" || ext === "m4a" || ext === "mp4") {
    return "audio/mp4";
  }
  if (lower === "audio/x-wav" || ext === "wav") {
    return "audio/wav";
  }
  if (lower === "audio/mpeg" || ext === "mp3") {
    return "audio/mp3";
  }
  if (lower === "video/webm" || lower === "audio/webm" || ext === "webm") {
    return "audio/webm";
  }
  if (
    lower === "audio/ogg" ||
    lower === "application/ogg" ||
    lower === "audio/opus" ||
    ext === "ogg" ||
    ext === "oga" ||
    ext === "opus"
  ) {
    return "audio/ogg";
  }
  if (lower === "audio/aac" || ext === "aac") {
    return "audio/aac";
  }
  if (lower === "audio/3gpp" || ext === "3gp" || ext === "amr") {
    return "audio/3gpp";
  }
  if (lower.startsWith("audio/")) {
    return lower;
  }
  return "audio/mp3";
}

const ALLOWED_TTS_VOICES = [
  "Kore",
  "Zephyr",
  "Aoede",
  "Leda",
  "Puck",
  "Charon",
  "Fenrir",
  "Orus",
];

async function synthesizeHumanSpeech(params: {
  text: string;
  voiceName?: string;
  voiceStyle?: string;
  speakerName?: string;
}): Promise<string | undefined> {
  const selectedVoice = ALLOWED_TTS_VOICES.includes(params.voiceName || "")
    ? params.voiceName!
    : "Zephyr";

  const effectiveStyle =
    params.voiceStyle?.trim() ||
    "Warm, spontaneous human voice recording a relaxed WhatsApp voice note to a friend. Natural breathing, expressive conversational cadence, never stiff or robotic.";

  const buildRequest = (model: string) =>
    v1BetaAi.models.generateContent({
      model,
      contents: [
        {
          role: "user",
          parts: [
            {
              text: params.text,
              speechMetadata: {
                ...(params.speakerName ? { speaker: params.speakerName } : {}),
                style: effectiveStyle,
              },
            },
          ],
        },
      ],
      config: {
        responseModalities: ["AUDIO"],
        speechConfig: {
          voiceConfig: {
            prebuiltVoiceConfig: { voiceName: selectedVoice },
          },
        },
      },
    });

  try {
    const resp = await withRetry(() => buildRequest("gemini-3.8-flash-tts"), 1, 500);
    const data = resp.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
    if (data) return data;
  } catch (err) {
    const raw = extractErrorText(err);
    // Retry with gemini-3.8-flash-lite-tts on quota/high-demand/transient errors
    if (
      !raw.includes("429") &&
      !raw.includes("503") &&
      !raw.includes("500") &&
      !raw.includes("UNAVAILABLE") &&
      !raw.includes("RESOURCE_EXHAUSTED") &&
      !raw.includes("NOT_FOUND")
    ) {
      throw err;
    }
  }

  const liteAllowed = ["Kore", "Zephyr", "Puck", "Charon", "Fenrir"];
  const liteVoice = liteAllowed.includes(selectedVoice) ? selectedVoice : "Zephyr";
  const fallbackResp = await withRetry(
    () =>
      v1BetaAi.models.generateContent({
        model: "gemini-3.8-flash-lite-tts",
        contents: [
          {
            role: "user",
            parts: [
              {
                text: params.text,
                speechMetadata: {
                  style: effectiveStyle,
                },
              },
            ],
          },
        ],
        config: {
          responseModalities: ["AUDIO"],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName: liteVoice },
            },
          },
        },
      }),
    1,
    500
  );
  return fallbackResp.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: "50mb" }));

  // Health endpoint
  app.get("/api/health", (_req, res) => {
    res.json({ ok: true, hasKey: Boolean(process.env.GEMINI_API_KEY) });
  });

  // Fallback redirect if Web Share Target hits server directly without active SW
  app.post("/share-audio", (_req, res) => {
    res.redirect(303, "/?shared=1");
  });

  // Fast low-latency text translation for live auto-subtitles & dialogue messages
  app.post("/api/translate-text", async (req, res) => {
    try {
      if (!process.env.GEMINI_API_KEY) {
        res.status(500).json({ error: "Clé API Gemini non configurée sur le serveur." });
        return;
      }

      const { text, targetLanguageName, sourceLanguageName } = req.body as {
        text?: string;
        targetLanguageName?: string;
        sourceLanguageName?: string;
      };

      if (!text || !text.trim() || !targetLanguageName) {
        res.status(400).json({ error: "Texte et langue cible requis." });
        return;
      }

      const ai = getAiClient();
      const response = await withRetry(
        () =>
          ai.models.generateContent({
            model: "gemini-4-hydrogen",
            contents: text.trim(),
            config: {
              thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
              systemInstruction: `Tu es un traducteur conversationnel fidèle et naturel (adapté aux messages vocaux Facebook/Messenger et sous-titres en direct). Traduis le message ${
                sourceLanguageName && sourceLanguageName !== "Détection auto"
                  ? `depuis (${sourceLanguageName}) `
                  : ""
              }vers (${targetLanguageName}). Réponds UNIQUEMENT avec la traduction finale, sans guillemets, sans explications, sans notes.`,
            },
          }),
        1,
        300
      );

      res.json({ translatedText: (response.text ?? "").trim() });
    } catch (err) {
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json({ error: formatted.message, code: formatted.code });
    }
  });

  // Transcribe pre-recorded audio (e.g. Facebook/Messenger voice clip) + segment subtitles + translate + optional voice synthesis
  app.post("/api/transcribe-audio", async (req, res) => {
    try {
      if (!process.env.GEMINI_API_KEY) {
        res.status(500).json({ error: "Clé API Gemini non configurée sur le serveur." });
        return;
      }

      const {
        audioBase64,
        mimeType,
        fileName,
        targetLanguageName,
        sourceLanguageName,
        durationSeconds,
        generateVoiceReply,
        voiceName,
        voiceStyle,
        speakerName,
      } = req.body as {
        audioBase64?: string;
        mimeType?: string;
        fileName?: string;
        targetLanguageName?: string;
        sourceLanguageName?: string;
        durationSeconds?: number;
        generateVoiceReply?: boolean;
        voiceName?: string;
        voiceStyle?: string;
        speakerName?: string;
      };

      if (!audioBase64 || !targetLanguageName) {
        res.status(400).json({ error: "Fichier audio et langue cible requis." });
        return;
      }

      const normalizedMime = normalizeAudioMimeType(mimeType, fileName);
      const ai = getAiClient();
      const totalDuration = Math.max(3, Math.round(durationSeconds || 12));

      let rawTranscript = "";
      let parsed: {
        detectedLanguage?: string;
        fullTranslation?: string;
        segments?: Array<{
          startSec: number;
          endSec: number;
          original: string;
          translated: string;
        }>;
      } = {};

      // Step 1: Dedicated speech transcription via gemini-3.5-transcribe (with retry)
      try {
        const transcribeResp = await withRetry(
          () =>
            v1BetaAi.models.generateContent({
              model: "gemini-3.5-transcribe",
              contents: {
                parts: [
                  {
                    inlineData: {
                      mimeType: normalizedMime,
                      data: audioBase64,
                    },
                  },
                  {
                    text:
                      sourceLanguageName && sourceLanguageName !== "Détection auto"
                        ? `Transcris fidèlement l'intégralité de cet enregistrement audio (${sourceLanguageName}) avec la ponctuation naturelle.`
                        : "Transcris fidèlement l'intégralité de cet enregistrement audio avec la ponctuation naturelle.",
                  },
                ],
              },
            }),
          1,
          500
        );

        rawTranscript = (transcribeResp.text ?? "").trim();
        if (!rawTranscript) {
          res.status(422).json({ error: "Aucune parole détectée dans cet enregistrement audio." });
          return;
        }

        // Step 2: Segment into subtitle cues and translate into target language
        const structuredResp = await withRetry(
          () =>
            ai.models.generateContent({
              model: "gemini-4-hydrogen",
              contents: `Transcription source (durée totale estimée: ${totalDuration} secondes):\n"""\n${rawTranscript}\n"""\n\nDécoupe ce texte en segments de sous-titres naturels (1 à 2 phrases courtes max par segment, répartis proportionnellement de 0 à ${totalDuration} secondes), détecte la langue source, et traduis chaque segment naturellement vers : ${targetLanguageName}.`,
              config: {
                thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
                responseMimeType: "application/json",
                responseSchema: {
                  type: Type.OBJECT,
                  properties: {
                    detectedLanguage: {
                      type: Type.STRING,
                      description: "Nom en français de la langue parlée détectée.",
                    },
                    fullTranslation: {
                      type: Type.STRING,
                      description: "Traduction complète et fluide du texte entier.",
                    },
                    segments: {
                      type: Type.ARRAY,
                      items: {
                        type: Type.OBJECT,
                        properties: {
                          startSec: { type: Type.NUMBER },
                          endSec: { type: Type.NUMBER },
                          original: { type: Type.STRING },
                          translated: { type: Type.STRING },
                        },
                      },
                    },
                  },
                },
              },
            }),
          1,
          500
        );

        parsed = JSON.parse((structuredResp.text ?? "{}").trim()) as typeof parsed;
      } catch (transcribeErr) {
        // Fallback to single-pass multimodal gemini-4-hydrogen if gemini-3.5-transcribe hits 503/500/429 high demand
        if (!isTransientGeminiError(transcribeErr)) {
          throw transcribeErr;
        }

        const fallbackResp = await withRetry(
          () =>
            ai.models.generateContent({
              model: "gemini-4-hydrogen",
              contents: {
                parts: [
                  {
                    inlineData: {
                      mimeType: normalizedMime,
                      data: audioBase64,
                    },
                  },
                  {
                    text: `Écoute cet enregistrement audio (${
                      sourceLanguageName && sourceLanguageName !== "Détection auto"
                        ? `langue attendue: ${sourceLanguageName}`
                        : "détecte la langue"
                    }, durée estimée: ${totalDuration} secondes). Transcris fidèlement tout ce qui est dit dans fullTranscript, découpe en segments chronologiques et traduis naturellement vers : ${targetLanguageName}.`,
                  },
                ],
              },
              config: {
                thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
                responseMimeType: "application/json",
                responseSchema: {
                  type: Type.OBJECT,
                  properties: {
                    detectedLanguage: {
                      type: Type.STRING,
                      description: "Nom en français de la langue parlée détectée.",
                    },
                    fullTranscript: {
                      type: Type.STRING,
                      description: "Transcription fidèle complète de l'audio.",
                    },
                    fullTranslation: {
                      type: Type.STRING,
                      description: "Traduction complète et fluide du texte entier.",
                    },
                    segments: {
                      type: Type.ARRAY,
                      items: {
                        type: Type.OBJECT,
                        properties: {
                          startSec: { type: Type.NUMBER },
                          endSec: { type: Type.NUMBER },
                          original: { type: Type.STRING },
                          translated: { type: Type.STRING },
                        },
                      },
                    },
                  },
                },
              },
            }),
          1,
          500
        );

        const fbParsed = JSON.parse((fallbackResp.text ?? "{}").trim()) as typeof parsed & {
          fullTranscript?: string;
        };
        rawTranscript = (fbParsed.fullTranscript || "").trim();
        if (!rawTranscript) {
          res.status(422).json({ error: "Aucune parole détectée dans cet enregistrement audio." });
          return;
        }
        parsed = fbParsed;
      }

      const fullTranslation = (parsed.fullTranslation || rawTranscript).trim();

      // Step 3 (Optional): Synthesize natural human voice reply via gemini-3.8-flash-tts
      let translatedAudioBase64: string | undefined;
      if (generateVoiceReply && fullTranslation) {
        try {
          translatedAudioBase64 = await synthesizeHumanSpeech({
            text: fullTranslation,
            voiceName,
            voiceStyle,
            speakerName,
          });
        } catch {
          // Do not fail the transcription if optional TTS fails
        }
      }

      res.json({
        detectedLanguage: parsed.detectedLanguage || "Détectée",
        fullTranscript: rawTranscript,
        fullTranslation,
        segments: Array.isArray(parsed.segments) ? parsed.segments : [],
        translatedAudioBase64,
        translatedAudioMimeType: translatedAudioBase64 ? "audio/wav" : undefined,
      });
    } catch (err) {
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json({ error: formatted.message, code: formatted.code });
    }
  });

  // Text-to-Speech readout for translated text via gemini-3.8-flash-tts (natural human voice design)
  app.post("/api/tts", async (req, res) => {
    try {
      if (!process.env.GEMINI_API_KEY) {
        res.status(500).json({ error: "Clé API Gemini non configurée sur le serveur." });
        return;
      }

      const { text, voiceName, voiceStyle, speakerName } = req.body as {
        text?: string;
        voiceName?: string;
        voiceStyle?: string;
        speakerName?: string;
      };

      if (!text || !text.trim()) {
        res.status(400).json({ error: "Texte requis pour la synthèse vocale." });
        return;
      }

      const base64Audio = await synthesizeHumanSpeech({
        text: text.trim(),
        voiceName,
        voiceStyle,
        speakerName,
      });

      if (!base64Audio) {
        res.status(500).json({ error: "Impossible de générer l'audio vocal." });
        return;
      }

      res.json({ audioBase64: base64Audio, mimeType: "audio/wav" });
    } catch (err) {
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json({ error: formatted.message, code: formatted.code });
    }
  });

  // Image-to-Video Animation via Interactions API (gemini-omni-1.2-flash)
  app.post("/api/animate-video", async (req, res) => {
    try {
      if (!process.env.GEMINI_API_KEY) {
        res.status(500).json({ error: "Clé API Gemini non configurée sur le serveur." });
        return;
      }

      const { imageBase64, mimeType, prompt, aspectRatio, duration } = req.body as {
        imageBase64?: string;
        mimeType?: string;
        prompt?: string;
        aspectRatio?: string;
        duration?: string;
      };

      if (!imageBase64 || !mimeType) {
        res.status(400).json({ error: "Veuillez fournir une photo à animer." });
        return;
      }

      const normalizedRatio: "16:9" | "9:16" = aspectRatio === "9:16" ? "9:16" : "16:9";
      const safePrompt =
        prompt && prompt.trim()
          ? prompt.trim()
          : "Subtle cinematic camera movement bringing this scene gently to life, realistic natural motion.";

      const allowedDurations = ["4s", "5s", "6s", "8s", "10s"];
      const safeDuration = allowedDurations.includes(duration || "") ? duration! : "6s";

      const ai = getAiClient();
      const interaction = await ai.interactions.create(
        {
          model: "gemini-omni-1.2-flash",
          input: [
            {
              type: "image",
              mime_type: mimeType,
              data: imageBase64,
            },
            {
              type: "text",
              text: safePrompt,
            },
          ],
          background: false,
          store: false,
          stream: false,
          response_format: {
            type: "video",
            aspect_ratio: normalizedRatio,
            duration: safeDuration,
          },
        },
        { timeout: 300000 }
      );

      const videoPart = interaction.output_video;
      if (!videoPart) {
        res.status(500).json({ error: "Aucune vidéo n'a été retournée par le modèle." });
        return;
      }

      if (videoPart.data) {
        res.json({
          videoBase64: videoPart.data,
          mimeType: videoPart.mime_type || "video/mp4",
          aspectRatio: normalizedRatio,
        });
        return;
      }

      if (videoPart.uri) {
        res.json({
          videoUri: videoPart.uri,
          mimeType: videoPart.mime_type || "video/mp4",
          aspectRatio: normalizedRatio,
        });
        return;
      }

      res.status(500).json({ error: "Format de vidéo inattendu retourné par l'API." });
    } catch (err) {
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json({ error: formatted.message, code: formatted.code });
    }
  });

  const server = http.createServer(app);

  // WebSocket server for real-time audio translation & live auto-subtitles
  const wss = new WebSocketServer({ noServer: true });

  server.on("upgrade", (request, socket, head) => {
    const url = new URL(request.url || "/", `http://${request.headers.host || "localhost"}`);
    if (url.pathname === "/ws/live") {
      wss.handleUpgrade(request, socket, head, (ws) => {
        wss.emit("connection", ws, request);
      });
    }
  });

  wss.on("connection", async (clientWs: WebSocket, request) => {
    const url = new URL(request.url || "/", `http://${request.headers.host || "localhost"}`);
    const mode = url.searchParams.get("mode") === "transcribe" ? "transcribe" : "translate";
    const targetLang = url.searchParams.get("targetLang") || "en";
    const sourceLang = url.searchParams.get("sourceLang") || "auto";

    if (!process.env.GEMINI_API_KEY) {
      clientWs.send(
        JSON.stringify({
          type: "error",
          message: "Clé API Gemini manquante dans Settings > Secrets.",
        })
      );
      clientWs.close();
      return;
    }

    // Live API requires v1beta on @google/genai >= 3.0.0
    const liveAi = getV1BetaAiClient();
    let liveSession: Awaited<ReturnType<typeof liveAi.live.connect>> | null = null;
    let isClosed = false;

    const sendSafe = (payload: Record<string, unknown>) => {
      if (clientWs.readyState === WebSocket.OPEN) {
        clientWs.send(JSON.stringify(payload));
      }
    };

    try {
      if (mode === "translate") {
        // Dedicated speech-to-speech live translation + live input/output subtitles
        liveSession = await liveAi.live.connect({
          model: "gemini-4-live-translate",
          config: {
            responseModalities: [Modality.AUDIO],
            inputAudioTranscription: {},
            outputAudioTranscription: {},
            translationConfig: {
              targetLanguageCode: targetLang,
              echoTargetLanguage: false,
            },
          },
          callbacks: {
            onopen: () => {
              sendSafe({ type: "ready", mode: "translate", targetLang });
            },
            onmessage: (message: LiveServerMessage) => {
              const content = message.serverContent;
              if (content?.inputTranscription?.text) {
                sendSafe({
                  type: "input_transcript",
                  text: content.inputTranscription.text,
                });
              }
              if (content?.outputTranscription?.text) {
                sendSafe({
                  type: "output_transcript",
                  text: content.outputTranscription.text,
                });
              }
              if (content?.turnComplete) {
                sendSafe({ type: "turn_complete" });
              }
              if (content?.interrupted) {
                sendSafe({ type: "interrupted" });
              }
              for (const part of content?.modelTurn?.parts ?? []) {
                if (part.inlineData?.data) {
                  sendSafe({ type: "audio", data: part.inlineData.data });
                }
              }
            },
            onerror: (err) => {
              const formatted = formatGeminiError(err);
              sendSafe({ type: "error", message: formatted.message });
            },
            onclose: () => {
              if (!isClosed) {
                sendSafe({ type: "closed" });
              }
            },
          },
        });
      } else {
        // Dedicated ultra-fast live auto-subtitling (STT)
        liveSession = await liveAi.live.connect({
          model: "gemini-3.5-transcribe-live",
          config: {
            responseModalities: [Modality.TEXT],
            inputAudioTranscription: {
              languageCodes: sourceLang !== "auto" ? [sourceLang] : [],
            },
          },
          callbacks: {
            onopen: () => {
              sendSafe({ type: "ready", mode: "transcribe", sourceLang });
            },
            onmessage: (message: LiveServerMessage) => {
              const content = message.serverContent;
              if (content?.interimInputTranscription?.text) {
                sendSafe({
                  type: "interim_transcript",
                  text: content.interimInputTranscription.text,
                });
              }
              if (content?.inputTranscription?.text) {
                sendSafe({
                  type: "input_transcript",
                  text: content.inputTranscription.text,
                  isFinal: true,
                });
              }
              if (content?.turnComplete) {
                sendSafe({ type: "turn_complete" });
              }
            },
            onerror: (err) => {
              const formatted = formatGeminiError(err);
              sendSafe({ type: "error", message: formatted.message });
            },
            onclose: () => {
              if (!isClosed) {
                sendSafe({ type: "closed" });
              }
            },
          },
        });
      }
    } catch (err) {
      const formatted = formatGeminiError(err);
      sendSafe({ type: "error", message: formatted.message });
      clientWs.close();
      return;
    }

    clientWs.on("message", (raw) => {
      if (!liveSession || isClosed) return;
      try {
        const msg = JSON.parse(raw.toString()) as { type?: string; data?: string };
        if (msg.type === "audio" && msg.data) {
          liveSession.sendRealtimeInput({
            audio: { data: msg.data, mimeType: "audio/pcm;rate=16000" },
          });
        }
      } catch {
        // Ignore malformed client chunks
      }
    });

    clientWs.on("close", () => {
      isClosed = true;
      if (liveSession) {
        try {
          liveSession.close();
        } catch {
          // Ignore close errors
        }
        liveSession = null;
      }
    });
  });

  // Vite dev middleware or static production serving
  if (process.env.NODE_ENV !== "production") {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        ws: { server },
        allowedHosts: true,
      },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, "dist");
    app.use(express.static(distDir));
    app.get("*", (_req, res) => {
      res.sendFile(path.join(distDir, "index.html"));
    });
  }

  server.listen(PORT, "0.0.0.0", () => {
    console.log(`Server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
