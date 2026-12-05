export type AppTab = "dialogue" | "live" | "video-studio" | "history";

export type LivePipelineMode = "translate" | "transcribe";

export type SubtitleSize = "sm" | "md" | "lg" | "xl";

export interface LanguageOption {
  code: string;
  label: string;
  nativeLabel: string;
}

export interface SubtitleCue {
  id: string;
  startSec: number;
  endSec: number;
  original: string;
  translated: string;
  timestamp: number;
  isFinal: boolean;
}

export interface SavedSession {
  id: string;
  title: string;
  createdAt: number;
  mode: LivePipelineMode | "audio-file" | "dialogue";
  sourceLang: string;
  targetLang: string;
  durationSec: number;
  cues: SubtitleCue[];
}

export interface AudioSegment {
  startSec: number;
  endSec: number;
  original: string;
  translated: string;
}

export interface AudioFileResult {
  detectedLanguage: string;
  fullTranscript: string;
  fullTranslation: string;
  segments: AudioSegment[];
  translatedAudioBase64?: string;
  translatedAudioMimeType?: string;
}

export interface DialogueMessage {
  id: string;
  sender: "A" | "B";
  sourceLangCode: string;
  targetLangCode: string;
  detectedLanguage?: string;
  originalText: string;
  translatedText: string;
  originalAudioUrl?: string;
  translatedAudioUrl?: string;
  segments: AudioSegment[];
  durationSec: number;
  createdAt: number;
}

export interface GeneratedVideoItem {
  id: string;
  createdAt: number;
  aspectRatio: "16:9" | "9:16";
  prompt: string;
  videoSrc: string;
  thumbnailSrc: string;
}
