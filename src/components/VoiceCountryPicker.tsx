import React, { useMemo, useRef, useState } from "react";
import {
  Check,
  ChevronDown,
  Globe,
  Loader2,
  Search,
  User,
  Volume2,
  X,
} from "lucide-react";
import {
  VOICE_COUNTRIES,
  VoiceGender,
  VoicePersona,
  getCountryByCode,
  getVoicePersonaById,
  getVoicesForCountry,
} from "../constants/voices";
import { speakWithDeviceVoice } from "../utils/offlineTranslator";
import { useOnlineStatus } from "../hooks/useOnlineStatus";

interface VoiceCountryPickerProps {
  selectedVoiceId: string;
  onSelectVoice: (voice: VoicePersona) => void;
  label?: string;
}

export const VoiceCountryPicker: React.FC<VoiceCountryPickerProps> = ({
  selectedVoiceId,
  onSelectVoice,
  label = "Voix naturelle (Pays & Genre)",
}) => {
  const isOnline = useOnlineStatus();
  const activeVoice = getVoicePersonaById(selectedVoiceId);
  const activeCountry = getCountryByCode(activeVoice.countryCode);

  const [isOpen, setIsOpen] = useState(false);
  const [browseCountryCode, setBrowseCountryCode] = useState<string>(
    activeVoice.countryCode
  );
  const [genderFilter, setGenderFilter] = useState<"all" | VoiceGender>("all");
  const [countryQuery, setCountryQuery] = useState("");
  const [previewingId, setPreviewingId] = useState<string | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const previewAudioRef = useRef<HTMLAudioElement | null>(null);

  const filteredCountries = useMemo(() => {
    const q = countryQuery.trim().toLowerCase();
    if (!q) return VOICE_COUNTRIES;
    return VOICE_COUNTRIES.filter(
      (c) =>
        c.name.toLowerCase().includes(q) || c.code.toLowerCase().includes(q)
    );
  }, [countryQuery]);

  const browseCountry = getCountryByCode(browseCountryCode);
  const countryVoices = getVoicesForCountry(browseCountryCode);

  const openModal = () => {
    setBrowseCountryCode(activeVoice.countryCode);
    setCountryQuery("");
    setPreviewError(null);
    setIsOpen(true);
  };

  const stopPreviewAudio = () => {
    if (previewAudioRef.current) {
      previewAudioRef.current.pause();
      previewAudioRef.current = null;
    }
  };

  const handlePreviewVoice = async (
    e: React.MouseEvent,
    voice: VoicePersona
  ) => {
    e.stopPropagation();
    setPreviewError(null);
    stopPreviewAudio();
    const country = getCountryByCode(voice.countryCode);

    if (!isOnline) {
      speakWithDeviceVoice(country.sampleText, country.langCode, 1, voice.gender);
      return;
    }

    setPreviewingId(voice.id);
    try {
      const resp = await fetch("/api/tts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text: country.sampleText,
          voiceName: voice.geminiVoice,
          voiceStyle: voice.stylePrompt,
          speakerName: voice.displayName,
        }),
      });
      const data = (await resp.json()) as {
        audioBase64?: string;
        error?: string;
      };
      if (!resp.ok || !data.audioBase64) {
        setPreviewError(data.error || "Aperçu vocal indisponible.");
        return;
      }
      const audio = new Audio(`data:audio/wav;base64,${data.audioBase64}`);
      previewAudioRef.current = audio;
      await audio.play();
    } catch {
      speakWithDeviceVoice(country.sampleText, country.langCode, 1, voice.gender);
    } finally {
      setPreviewingId(null);
    }
  };

  const handleChoose = (voice: VoicePersona) => {
    stopPreviewAudio();
    onSelectVoice(voice);
    setIsOpen(false);
  };

  const renderVoiceCard = (voice: VoicePersona) => {
    const isSelected = voice.id === activeVoice.id;
    const isPreviewing = previewingId === voice.id;
    return (
      <div
        key={voice.id}
        role="button"
        tabIndex={0}
        onClick={() => handleChoose(voice)}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            handleChoose(voice);
          }
        }}
        className={`rounded-xl border p-3 flex items-center justify-between gap-2.5 cursor-pointer transition-colors ${
          isSelected
            ? "border-blue-600 bg-blue-50/70 dark:bg-blue-950/35 dark:border-blue-500"
            : "border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 hover:border-slate-300 dark:hover:border-slate-700"
        }`}
      >
        <div className="min-w-0 flex-1 space-y-0.5">
          <div className="flex items-center gap-1.5">
            <span className="text-sm font-semibold text-slate-900 dark:text-white truncate">
              {voice.displayName}
            </span>
            {isSelected && (
              <Check className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
            )}
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
            {voice.trait}
          </p>
        </div>

        <button
          type="button"
          onClick={(e) => void handlePreviewVoice(e, voice)}
          aria-label={`Écouter la voix de ${voice.displayName}`}
          className="min-h-[36px] px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 flex items-center gap-1.5 whitespace-nowrap shrink-0"
        >
          {isPreviewing ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-600" />
          ) : (
            <Volume2 className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
          )}
          <span>Tester</span>
        </button>
      </div>
    );
  };

  return (
    <div className="space-y-1.5">
      <span className="block text-xs font-medium text-slate-500 dark:text-slate-400">
        {label}
      </span>
      <button
        type="button"
        onClick={openModal}
        className="w-full min-h-[46px] px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800/80 flex items-center justify-between gap-2 text-left transition-colors"
      >
        <div className="min-w-0 flex items-center gap-2.5">
          <Globe className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
          <div className="min-w-0">
            <div className="text-sm font-semibold text-slate-900 dark:text-white truncate">
              {activeVoice.displayName} · {activeCountry.name}
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
              {activeVoice.gender === "female" ? "Voix de fille" : "Voix de garçon"} ·{" "}
              {activeVoice.trait}
            </div>
          </div>
        </div>
        <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
      </button>

      {isOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Choisir un pays et une voix fille ou garçon"
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/55 backdrop-blur-sm p-0 sm:p-4"
        >
          <div className="w-full sm:max-w-2xl max-h-[90vh] flex flex-col rounded-t-2xl sm:rounded-2xl bg-white dark:bg-[#131722] border border-slate-200 dark:border-slate-800 overflow-hidden">
            {/* Header */}
            <div className="px-4 sm:px-5 py-3.5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3 shrink-0">
              <div>
                <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                  Voix humaines par pays (Fille / Garçon)
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Choisissez un pays puis écoutez et sélectionnez une voix naturelle.
                </p>
              </div>
              <button
                type="button"
                aria-label="Fermer"
                onClick={() => {
                  stopPreviewAudio();
                  setIsOpen(false);
                }}
                className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Scrollable Body */}
            <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-5">
              {/* Step 1: Country selector */}
              <div className="space-y-2.5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <span className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                    1. Choisir un pays
                  </span>
                  <div className="relative sm:w-56">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={countryQuery}
                      onChange={(e) => setCountryQuery(e.target.value)}
                      placeholder="Ex : Italie, France…"
                      className="w-full min-h-[36px] pl-8 pr-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-1.5 max-h-40 overflow-y-auto pr-1">
                  {filteredCountries.map((c) => {
                    const active = c.code === browseCountryCode;
                    return (
                      <button
                        key={c.code}
                        type="button"
                        onClick={() => setBrowseCountryCode(c.code)}
                        className={`min-h-[38px] px-2.5 py-1.5 rounded-xl border text-xs font-medium flex items-center gap-2 transition-colors text-left ${
                          active
                            ? "border-blue-600 bg-blue-600 text-white"
                            : "border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:border-slate-300 dark:hover:border-slate-700"
                        }`}
                      >
                        <span
                          className={`text-[10px] font-mono font-bold px-1.5 py-0.5 rounded ${
                            active
                              ? "bg-white/20 text-white"
                              : "bg-slate-200/80 dark:bg-slate-800 text-slate-600 dark:text-slate-400"
                          }`}
                        >
                          {c.code}
                        </span>
                        <span className="truncate">{c.name}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Step 2: Female & Male Voices for Chosen Country */}
              <div className="space-y-3 pt-1 border-t border-slate-100 dark:border-slate-800">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                    2. Voix disponibles — {browseCountry.name}
                  </span>

                  <div className="inline-flex p-1 bg-slate-100 dark:bg-slate-800/80 rounded-xl">
                    {(
                      [
                        { id: "all", label: "Toutes" },
                        { id: "female", label: "Fille" },
                        { id: "male", label: "Garçon" },
                      ] as const
                    ).map((tab) => (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setGenderFilter(tab.id)}
                        className={`min-h-[32px] px-3 rounded-lg text-xs font-medium transition-colors ${
                          genderFilter === tab.id
                            ? "bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm"
                            : "text-slate-600 dark:text-slate-400"
                        }`}
                      >
                        {tab.label}
                      </button>
                    ))}
                  </div>
                </div>

                {previewError && (
                  <p className="text-xs text-rose-600 dark:text-rose-400">
                    {previewError}
                  </p>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {(genderFilter === "all" || genderFilter === "female") && (
                    <div className="space-y-2">
                      <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300">
                        <User className="w-3.5 h-3.5 text-rose-500" />
                        <span>Voix de Fille ({countryVoices.female.length})</span>
                      </div>
                      <div className="space-y-2">
                        {countryVoices.female.map(renderVoiceCard)}
                      </div>
                    </div>
                  )}

                  {(genderFilter === "all" || genderFilter === "male") && (
                    <div className="space-y-2">
                      <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300">
                        <User className="w-3.5 h-3.5 text-blue-600" />
                        <span>Voix de Garçon ({countryVoices.male.length})</span>
                      </div>
                      <div className="space-y-2">
                        {countryVoices.male.map(renderVoiceCard)}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
