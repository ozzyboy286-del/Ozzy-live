import { LanguageOption, SubtitleCue, AudioSegment } from "../types";

export const SOURCE_LANGUAGES: LanguageOption[] = [
  { code: "auto", label: "Détection auto", nativeLabel: "Auto" },
  { code: "fr", label: "Français", nativeLabel: "Français" },
  { code: "en", label: "Anglais", nativeLabel: "English" },
  { code: "es", label: "Espagnol", nativeLabel: "Español" },
  { code: "de", label: "Allemand", nativeLabel: "Deutsch" },
  { code: "it", label: "Italien", nativeLabel: "Italiano" },
  { code: "pt", label: "Portugais", nativeLabel: "Português" },
  { code: "ar", label: "Arabe", nativeLabel: "العربية" },
  { code: "ja", label: "Japonais", nativeLabel: "日本語" },
  { code: "ko", label: "Coréen", nativeLabel: "한국어" },
  { code: "zh", label: "Mandarin", nativeLabel: "中文" },
  { code: "hi", label: "Hindi", nativeLabel: "हिन्दी" },
  { code: "ru", label: "Russe", nativeLabel: "Русский" },
  { code: "nl", label: "Néerlandais", nativeLabel: "Nederlands" },
  { code: "tr", label: "Turc", nativeLabel: "Türkçe" },
  { code: "pl", label: "Polonais", nativeLabel: "Polski" },
];

export const TARGET_LANGUAGES: LanguageOption[] = SOURCE_LANGUAGES.filter(
  (lang) => lang.code !== "auto"
);

export function getLanguageLabel(code: string): string {
  const found = SOURCE_LANGUAGES.find((l) => l.code === code);
  return found ? found.label : code.toUpperCase();
}

export function formatDuration(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

function formatSrtTimestamp(seconds: number): string {
  const safe = Math.max(0, seconds);
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = Math.floor(safe % 60);
  const ms = Math.floor((safe - Math.floor(safe)) * 1000);
  return `${String(hrs).padStart(2, "0")}:${String(mins).padStart(2, "0")}:${String(
    secs
  ).padStart(2, "0")},${String(ms).padStart(3, "0")}`;
}

export function buildSrtContent(
  cues: Array<Pick<SubtitleCue | AudioSegment, "startSec" | "endSec" | "original" | "translated">>,
  bilingual = true
): string {
  return cues
    .map((cue, idx) => {
      const start = formatSrtTimestamp(cue.startSec);
      const end = formatSrtTimestamp(Math.max(cue.endSec, cue.startSec + 1.5));
      const lines =
        bilingual && cue.original && cue.translated && cue.original !== cue.translated
          ? `${cue.translated}\n${cue.original}`
          : cue.translated || cue.original;
      return `${idx + 1}\n${start} --> ${end}\n${lines}\n`;
    })
    .join("\n");
}

export function buildTxtContent(
  cues: Array<Pick<SubtitleCue | AudioSegment, "startSec" | "original" | "translated">>
): string {
  return cues
    .map((cue) => {
      const ts = formatDuration(cue.startSec);
      if (cue.original && cue.translated) {
        return `[${ts}] ${cue.original}\n-> ${cue.translated}`;
      }
      return `[${ts}] ${cue.translated || cue.original}`;
    })
    .join("\n\n");
}

export function downloadTextFile(filename: string, content: string, mime = "text/plain;charset=utf-8") {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
