import type { UiLanguage, VoiceMode } from "../types";
import { base64ToWavBlob } from "./wavProcessor";

export interface ServerTtsStatus {
  serverTtsAvailable: boolean;
  maxTextLength: number;
  rateLimitMax: number;
  rateLimitWindowSeconds: number;
  supportedLanguages: string[];
  supportedVoices: string[];
  legacyOtpRemoved: boolean;
}

export interface ServerDialogueTurn {
  speaker: "male" | "female";
  text: string;
}

export interface SynthesizeResult {
  engine: "server-gemini" | "browser-fallback";
  wavBlob?: Blob;
  audioUrl?: string;
  model?: string;
  fallbackReason?: string;
}

export async function fetchTtsStatus(): Promise<ServerTtsStatus> {
  const res = await fetch("/api/tts/status");
  if (!res.ok) {
    throw new Error(`HTTP ${res.status}`);
  }
  return (await res.json()) as ServerTtsStatus;
}

export async function requestServerTts(params: {
  language: UiLanguage;
  voiceType: VoiceMode;
  text: string;
  dialogueTurns?: ServerDialogueTurn[];
}): Promise<SynthesizeResult> {
  try {
    const res = await fetch("/api/tts/synthesize", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(params),
    });

    const data = (await res.json()) as {
      audioBase64?: string;
      mimeType?: string;
      model?: string;
      error?: string;
      fallbackRecommended?: boolean;
    };

    if (!res.ok || !data.audioBase64) {
      return {
        engine: "browser-fallback",
        fallbackReason: data.error || `HTTP ${res.status}`,
      };
    }

    const wavBlob = base64ToWavBlob(data.audioBase64, data.mimeType || "audio/wav");
    const audioUrl = URL.createObjectURL(wavBlob);

    return {
      engine: "server-gemini",
      wavBlob,
      audioUrl,
      model: data.model,
    };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Network offline";
    return {
      engine: "browser-fallback",
      fallbackReason: msg,
    };
  }
}

function pickBrowserVoice(
  voices: SpeechSynthesisVoice[],
  language: UiLanguage,
  speaker: "male" | "female"
): SpeechSynthesisVoice | null {
  const langPrefix = language === "fr" ? "fr" : "en";
  const matchingLang = voices.filter((v) => v.lang.toLowerCase().startsWith(langPrefix));
  const pool = matchingLang.length > 0 ? matchingLang : voices;
  if (pool.length === 0) return null;

  const maleKeywords = ["thomas", "nicolas", "paul", "daniel", "david", "alex", "mark", "male", "homme", "henri", "george"];
  const femaleKeywords = ["amelie", "amélie", "marie", "audrey", "samantha", "victoria", "karen", "female", "femme", "hortense", "julie", "claire"];
  const keywords = speaker === "male" ? maleKeywords : femaleKeywords;

  const preferred = pool.find((v) =>
    keywords.some((kw) => v.name.toLowerCase().includes(kw))
  );
  if (preferred) return preferred;

  // Fallback to distinct voice indices so male & female differ when multiple voices exist
  if (speaker === "female" && pool.length > 1) return pool[1];
  return pool[0];
}

export function stopBrowserSpeech(): void {
  if (typeof window !== "undefined" && "speechSynthesis" in window) {
    window.speechSynthesis.cancel();
  }
}

export function speakWithBrowserFallback(params: {
  language: UiLanguage;
  voiceType: VoiceMode;
  text: string;
  dialogueTurns?: ServerDialogueTurn[];
  onTurnChange?: (index: number) => void;
  onComplete: () => void;
  onError: (msg: string) => void;
}): void {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) {
    params.onError(
      params.language === "fr"
        ? "La synthèse vocale locale n'est pas prise en charge par ce navigateur."
        : "Local browser speech synthesis is not supported in this browser."
    );
    return;
  }

  const synth = window.speechSynthesis;
  synth.cancel();

  const runQueue = () => {
    const voices = synth.getVoices();
    const turns: ServerDialogueTurn[] =
      params.voiceType === "dialogue" && params.dialogueTurns && params.dialogueTurns.length > 0
        ? params.dialogueTurns
        : [
            {
              speaker: params.voiceType === "female" ? "female" : "male",
              text: params.text,
            },
          ];

    let index = 0;

    const speakNext = () => {
      if (index >= turns.length) {
        params.onTurnChange?.(-1);
        params.onComplete();
        return;
      }

      const turn = turns[index];
      params.onTurnChange?.(index);

      const utterance = new SpeechSynthesisUtterance(turn.text);
      utterance.lang = params.language === "fr" ? "fr-FR" : "en-US";
      const chosenVoice = pickBrowserVoice(voices, params.language, turn.speaker);
      if (chosenVoice) {
        utterance.voice = chosenVoice;
      }
      // Subtle pitch separation ensures Male vs Female remains audibly distinct even on single-voice systems
      utterance.pitch = turn.speaker === "male" ? 0.88 : 1.12;
      utterance.rate = 0.98;

      utterance.onend = () => {
        index += 1;
        speakNext();
      };
      utterance.onerror = () => {
        params.onTurnChange?.(-1);
        params.onComplete();
      };

      synth.speak(utterance);
    };

    speakNext();
  };

  if (synth.getVoices().length === 0) {
    const onVoices = () => {
      synth.removeEventListener("voiceschanged", onVoices);
      runQueue();
    };
    synth.addEventListener("voiceschanged", onVoices);
    // Safety timeout in case voiceschanged never fires
    setTimeout(() => {
      synth.removeEventListener("voiceschanged", onVoices);
      runQueue();
    }, 250);
  } else {
    runQueue();
  }
}
