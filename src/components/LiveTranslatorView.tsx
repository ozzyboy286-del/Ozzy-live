import React, { useEffect, useRef, useState, useCallback } from "react";
import {
  Mic,
  Square,
  Volume2,
  VolumeX,
  ArrowLeftRight,
  Maximize2,
  Minimize2,
  Download,
  Copy,
  Check,
  Trash2,
  BookmarkPlus,
  Captions,
  Languages,
  AlertCircle,
  WifiOff,
} from "lucide-react";
import {
  LivePipelineMode,
  SavedSession,
  SubtitleCue,
  SubtitleSize,
} from "../types";
import {
  SOURCE_LANGUAGES,
  TARGET_LANGUAGES,
  buildSrtContent,
  buildTxtContent,
  downloadTextFile,
  formatDuration,
  getLanguageLabel,
} from "../constants/languages";
import {
  PcmPlaybackQueue,
  downsampleFloat32,
  float32ToInt16Base64,
} from "../utils/audioPcm";
import { useOnlineStatus } from "../hooks/useOnlineStatus";
import {
  OfflineDictationController,
  isDeviceDictationSupported,
  speakWithDeviceVoice,
  startOfflineDictation,
  translateOffline,
} from "../utils/offlineTranslator";
import { VoiceCountryPicker } from "./VoiceCountryPicker";
import { VoicePersona, getVoicePersonaById } from "../constants/voices";

interface LiveTranslatorViewProps {
  onSaveSession: (session: SavedSession) => void;
}

const SUBTITLE_SIZE_CLASSES: Record<SubtitleSize, string> = {
  sm: "text-base sm:text-lg leading-relaxed",
  md: "text-lg sm:text-xl leading-relaxed",
  lg: "text-xl sm:text-2xl leading-snug",
  xl: "text-2xl sm:text-3xl leading-snug",
};

export const LiveTranslatorView: React.FC<LiveTranslatorViewProps> = ({
  onSaveSession,
}) => {
  const [mode, setMode] = useState<LivePipelineMode>("translate");
  const [sourceLang, setSourceLang] = useState<string>("auto");
  const [targetLang, setTargetLang] = useState<string>("en");
  const [voiceOutputEnabled, setVoiceOutputEnabled] = useState<boolean>(true);
  const [bilingualSubtitles, setBilingualSubtitles] = useState<boolean>(true);
  const [autoTranslateCaptions, setAutoTranslateCaptions] = useState<boolean>(true);
  const [subtitleSize, setSubtitleSize] = useState<SubtitleSize>("lg");
  const [isFullscreenCaptions, setIsFullscreenCaptions] = useState<boolean>(false);

  const [isConnecting, setIsConnecting] = useState<boolean>(false);
  const [isRecording, setIsRecording] = useState<boolean>(false);
  const [elapsedSec, setElapsedSec] = useState<number>(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copied, setCopied] = useState<boolean>(false);
  const [savedNotice, setSavedNotice] = useState<boolean>(false);

  const isOnline = useOnlineStatus();
  const [isOfflineMode, setIsOfflineMode] = useState<boolean>(false);
  const [selectedVoiceId, setSelectedVoiceId] = useState<string>(() => {
    try {
      return localStorage.getItem("ozzylive_voice_persona_v1") || "FR-F-1";
    } catch {
      return "FR-F-1";
    }
  });
  const activeVoice = getVoicePersonaById(selectedVoiceId);
  const [cues, setCues] = useState<SubtitleCue[]>([]);
  const [activeOriginal, setActiveOriginal] = useState<string>("");
  const [activeTranslated, setActiveTranslated] = useState<string>("");

  // Mutable refs to prevent stale closures in audio/ws callbacks
  const wsRef = useRef<WebSocket | null>(null);
  const inputCtxRef = useRef<AudioContext | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const offlineDictationRef = useRef<OfflineDictationController | null>(null);
  const playbackQueueRef = useRef<PcmPlaybackQueue>(new PcmPlaybackQueue());
  const rafRef = useRef<number | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const feedEndRef = useRef<HTMLDivElement | null>(null);

  const sessionStartMsRef = useRef<number>(0);
  const turnStartSecRef = useRef<number>(0);
  const activeOriginalRef = useRef<string>("");
  const activeTranslatedRef = useRef<string>("");
  const isSessionActiveRef = useRef<boolean>(false);
  const modeRef = useRef<LivePipelineMode>(mode);
  const targetLangRef = useRef<string>(targetLang);
  const sourceLangRef = useRef<string>(sourceLang);
  const autoTranslateRef = useRef<boolean>(autoTranslateCaptions);

  useEffect(() => {
    modeRef.current = mode;
  }, [mode]);
  useEffect(() => {
    targetLangRef.current = targetLang;
  }, [targetLang]);
  useEffect(() => {
    sourceLangRef.current = sourceLang;
  }, [sourceLang]);
  useEffect(() => {
    autoTranslateRef.current = autoTranslateCaptions;
  }, [autoTranslateCaptions]);

  useEffect(() => {
    playbackQueueRef.current.setMuted(!voiceOutputEnabled);
  }, [voiceOutputEnabled]);

  useEffect(() => {
    feedEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [cues, activeOriginal, activeTranslated]);

  // Timer when recording
  useEffect(() => {
    if (!isRecording) return;
    const id = window.setInterval(() => {
      setElapsedSec(Math.floor((Date.now() - sessionStartMsRef.current) / 1000));
    }, 500);
    return () => window.clearInterval(id);
  }, [isRecording]);

  const commitTurnToCues = useCallback(
    async (origText: string, transText: string) => {
      const cleanOrig = origText.trim();
      const cleanTrans = transText.trim();
      if (!cleanOrig && !cleanTrans) return;

      const endSec = Math.max(
        turnStartSecRef.current + 1,
        (Date.now() - sessionStartMsRef.current) / 1000
      );
      const startSec = turnStartSecRef.current;
      turnStartSecRef.current = endSec;

      const cueId = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

      // If in auto-subtitling mode and bilingual translation is requested, translate finalized cue
      if (modeRef.current === "transcribe" && autoTranslateRef.current && cleanOrig && !cleanTrans) {
        setCues((prev) => [
          ...prev,
          {
            id: cueId,
            startSec,
            endSec,
            original: cleanOrig,
            translated: "Traduction…",
            timestamp: Date.now(),
            isFinal: true,
          },
        ]);

        if (!navigator.onLine) {
          const offlineRes = await translateOffline(
            cleanOrig,
            sourceLangRef.current === "auto" ? "fr" : sourceLangRef.current,
            targetLangRef.current
          );
          setCues((prev) =>
            prev.map((c) =>
              c.id === cueId
                ? { ...c, translated: offlineRes.translatedText }
                : c
            )
          );
          return;
        }

        try {
          const resp = await fetch("/api/translate-text", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              text: cleanOrig,
              sourceLanguageName: getLanguageLabel(sourceLangRef.current),
              targetLanguageName: getLanguageLabel(targetLangRef.current),
            }),
          });
          if (resp.ok) {
            const data = (await resp.json()) as { translatedText?: string };
            setCues((prev) =>
              prev.map((c) =>
                c.id === cueId
                  ? { ...c, translated: data.translatedText || cleanOrig }
                  : c
              )
            );
          } else {
            const offlineRes = await translateOffline(
              cleanOrig,
              sourceLangRef.current === "auto" ? "fr" : sourceLangRef.current,
              targetLangRef.current
            );
            setCues((prev) =>
              prev.map((c) =>
                c.id === cueId ? { ...c, translated: offlineRes.translatedText } : c
              )
            );
          }
        } catch {
          const offlineRes = await translateOffline(
            cleanOrig,
            sourceLangRef.current === "auto" ? "fr" : sourceLangRef.current,
            targetLangRef.current
          );
          setCues((prev) =>
            prev.map((c) =>
              c.id === cueId ? { ...c, translated: offlineRes.translatedText } : c
            )
          );
        }
        return;
      }

      setCues((prev) => [
        ...prev,
        {
          id: cueId,
          startSec,
          endSec,
          original: cleanOrig,
          translated: cleanTrans,
          timestamp: Date.now(),
          isFinal: true,
        },
      ]);
    },
    []
  );

  const drawWaveform = useCallback(() => {
    const canvas = canvasRef.current;
    const analyser = analyserRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    if (canvas.width !== width * dpr || canvas.height !== height * dpr) {
      canvas.width = width * dpr;
      canvas.height = height * dpr;
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);

    const bars = 36;
    const gap = 3;
    const barWidth = Math.max(2, (width - (bars - 1) * gap) / bars);

    let dataArray: Uint8Array<ArrayBuffer> | null = null;
    if (analyser) {
      dataArray = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount));
      analyser.getByteFrequencyData(dataArray);
    }

    for (let i = 0; i < bars; i++) {
      let amplitude = 0.08;
      if (dataArray) {
        const binIndex = Math.min(
          dataArray.length - 1,
          Math.floor((i / bars) * (dataArray.length * 0.6))
        );
        amplitude = Math.max(0.08, dataArray[binIndex] / 255);
      }
      const barHeight = Math.max(4, amplitude * (height - 8));
      const x = i * (barWidth + gap);
      const y = (height - barHeight) / 2;

      ctx.fillStyle = analyser
        ? amplitude > 0.35
          ? "#2563EB"
          : "#64748B"
        : "rgba(148, 163, 184, 0.35)";
      ctx.beginPath();
      ctx.roundRect(x, y, barWidth, barHeight, 2);
      ctx.fill();
    }

    if (analyserRef.current) {
      rafRef.current = requestAnimationFrame(drawWaveform);
    }
  }, []);

  const stopSession = useCallback(async () => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    analyserRef.current = null;

    if (processorRef.current) {
      processorRef.current.disconnect();
      processorRef.current.onaudioprocess = null;
      processorRef.current = null;
    }
    if (inputCtxRef.current) {
      try {
        await inputCtxRef.current.close();
      } catch {
        // Ignore close errors
      }
      inputCtxRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (offlineDictationRef.current) {
      offlineDictationRef.current.stop();
      offlineDictationRef.current = null;
    }

    if (wsRef.current) {
      try {
        wsRef.current.close();
      } catch {
        // Ignore close errors
      }
      wsRef.current = null;
    }

    playbackQueueRef.current.clear();

    // Flush any pending active subtitle text
    const pendingOrig = activeOriginalRef.current;
    const pendingTrans = activeTranslatedRef.current;
    if (pendingOrig.trim() || pendingTrans.trim()) {
      void commitTurnToCues(pendingOrig, pendingTrans);
    }
    activeOriginalRef.current = "";
    activeTranslatedRef.current = "";
    setActiveOriginal("");
    setActiveTranslated("");

    isSessionActiveRef.current = false;
    setIsOfflineMode(false);
    setIsConnecting(false);
    setIsRecording(false);
    drawWaveform();
  }, [commitTurnToCues, drawWaveform]);

  useEffect(() => {
    const handleVisibility = () => {
      if (isSessionActiveRef.current) {
        playbackQueueRef.current.ensureContext();
        if (inputCtxRef.current?.state === "suspended") {
          void inputCtxRef.current.resume();
        }
      }
    };
    document.addEventListener("visibilitychange", handleVisibility);
    return () => document.removeEventListener("visibilitychange", handleVisibility);
  }, []);

  useEffect(() => {
    if ("mediaSession" in navigator) {
      try {
        if (isRecording) {
          navigator.mediaSession.metadata = new MediaMetadata({
            title:
              mode === "translate"
                ? `Traduction en direct → ${getLanguageLabel(targetLang)}`
                : "Sous-titrage automatique en direct",
            artist: "OzzyLive · jboy Ozzy",
          });
          navigator.mediaSession.playbackState = "playing";
        } else {
          navigator.mediaSession.playbackState = "none";
        }
      } catch {
        // Ignore unsupported MediaSession
      }
    }
  }, [isRecording, mode, targetLang]);

  useEffect(() => {
    drawWaveform();
    return () => {
      void stopSession();
      void playbackQueueRef.current.dispose();
    };
  }, [drawWaveform, stopSession]);

  const startSession = async () => {
    setErrorMsg(null);
    isSessionActiveRef.current = true;
    setIsConnecting(true);

    if (!navigator.onLine) {
      if (!isDeviceDictationSupported()) {
        setErrorMsg(
          "Sans connexion internet, ce navigateur ne supporte pas la dictée vocale en direct. Utilisez l'onglet Dialogue avec le guide de phrases et la mémoire hors-ligne."
        );
        isSessionActiveRef.current = false;
        setIsConnecting(false);
        return;
      }

      sessionStartMsRef.current = Date.now();
      turnStartSecRef.current = 0;
      setElapsedSec(0);
      setIsOfflineMode(true);
      setIsConnecting(false);
      setIsRecording(true);

      const dictation = startOfflineDictation(
        sourceLangRef.current,
        (interimText) => {
          activeOriginalRef.current = interimText;
          setActiveOriginal(interimText);
        },
        (finalText) => {
          activeOriginalRef.current = "";
          setActiveOriginal("");
          const effSource =
            sourceLangRef.current === "auto" ? "fr" : sourceLangRef.current;
          void translateOffline(finalText, effSource, targetLangRef.current).then(
            ({ translatedText }) => {
              const finalTrans =
                modeRef.current === "translate" || autoTranslateRef.current
                  ? translatedText
                  : "";
              void commitTurnToCues(finalText, finalTrans);
              if (
                voiceOutputEnabled &&
                modeRef.current === "translate" &&
                finalTrans
              ) {
                speakWithDeviceVoice(
                  finalTrans,
                  targetLangRef.current,
                  1,
                  activeVoice.gender
                );
              }
            }
          );
        },
        (msg) => {
          setErrorMsg(msg);
          void stopSession();
        },
        () => {
          if (isSessionActiveRef.current) {
            void stopSession();
          }
        }
      );

      if (!dictation) {
        isSessionActiveRef.current = false;
        setIsOfflineMode(false);
        setIsRecording(false);
        return;
      }
      offlineDictationRef.current = dictation;
      return;
    }

    try {
      // Unlock 24kHz playback context inside user gesture
      playbackQueueRef.current.ensureContext();
      playbackQueueRef.current.setMuted(!voiceOutputEnabled);

      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
          channelCount: 1,
        },
      });
      streamRef.current = stream;

      const inputCtx = new AudioContext({ sampleRate: 16000 });
      inputCtxRef.current = inputCtx;

      const source = inputCtx.createMediaStreamSource(stream);
      const analyser = inputCtx.createAnalyser();
      analyser.fftSize = 128;
      analyserRef.current = analyser;

      const processor = inputCtx.createScriptProcessor(4096, 1, 1);
      processorRef.current = processor;

      source.connect(analyser);
      source.connect(processor);
      processor.connect(inputCtx.destination);

      const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
      const wsUrl = `${protocol}//${window.location.host}/ws/live?mode=${encodeURIComponent(
        mode
      )}&targetLang=${encodeURIComponent(targetLang)}&sourceLang=${encodeURIComponent(
        sourceLang
      )}`;
      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      ws.onopen = () => {
        sessionStartMsRef.current = Date.now();
        turnStartSecRef.current = 0;
        setElapsedSec(0);
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data) as {
            type: string;
            text?: string;
            data?: string;
            message?: string;
            isFinal?: boolean;
          };

          if (msg.type === "ready") {
            setIsConnecting(false);
            setIsRecording(true);
            drawWaveform();
          } else if (msg.type === "error") {
            setErrorMsg(msg.message || "Erreur de connexion temps réel.");
            void stopSession();
          } else if (msg.type === "interim_transcript" && msg.text) {
            activeOriginalRef.current = msg.text;
            setActiveOriginal(msg.text);
          } else if (msg.type === "input_transcript" && msg.text) {
            if (modeRef.current === "transcribe" && msg.isFinal) {
              const finalSentence = msg.text.trim();
              activeOriginalRef.current = "";
              setActiveOriginal("");
              void commitTurnToCues(finalSentence, "");
            } else {
              activeOriginalRef.current =
                (activeOriginalRef.current ? activeOriginalRef.current + " " : "") +
                msg.text.trim();
              setActiveOriginal(activeOriginalRef.current);
            }
          } else if (msg.type === "output_transcript" && msg.text) {
            activeTranslatedRef.current =
              (activeTranslatedRef.current ? activeTranslatedRef.current + " " : "") +
              msg.text.trim();
            setActiveTranslated(activeTranslatedRef.current);
          } else if (msg.type === "turn_complete") {
            if (
              activeOriginalRef.current.trim() ||
              activeTranslatedRef.current.trim()
            ) {
              const orig = activeOriginalRef.current;
              const trans = activeTranslatedRef.current;
              activeOriginalRef.current = "";
              activeTranslatedRef.current = "";
              setActiveOriginal("");
              setActiveTranslated("");
              void commitTurnToCues(orig, trans);
            }
          } else if (msg.type === "interrupted") {
            playbackQueueRef.current.clear();
          } else if (msg.type === "audio" && msg.data) {
            playbackQueueRef.current.enqueueBase64Pcm(msg.data);
          }
        } catch {
          // Ignore parse errors
        }
      };

      ws.onerror = () => {
        setErrorMsg("La connexion WebSocket temps réel a échoué.");
        void stopSession();
      };

      ws.onclose = () => {
        if (isSessionActiveRef.current) {
          void stopSession();
        }
      };

      processor.onaudioprocess = (e) => {
        if (wsRef.current?.readyState !== WebSocket.OPEN) return;
        const channel = e.inputBuffer.getChannelData(0);
        const pcm16k = downsampleFloat32(channel, inputCtx.sampleRate, 16000);
        const base64 = float32ToInt16Base64(pcm16k);
        wsRef.current.send(JSON.stringify({ type: "audio", data: base64 }));
      };
    } catch (err) {
      const message =
        err instanceof Error && err.name === "NotAllowedError"
          ? "Autorisez l'accès au microphone dans votre navigateur pour lancer la traduction en direct."
          : err instanceof Error
          ? err.message
          : "Impossible d'accéder au microphone.";
      setErrorMsg(message);
      void stopSession();
    }
  };

  const handleToggleMic = () => {
    if (isRecording || isConnecting) {
      void stopSession();
    } else {
      void startSession();
    }
  };

  const handleSwapLanguages = () => {
    if (sourceLang === "auto") {
      setSourceLang(targetLang);
      setTargetLang("fr");
      return;
    }
    const prevSource = sourceLang;
    setSourceLang(targetLang);
    setTargetLang(prevSource);
  };

  const handleCopyAll = async () => {
    if (cues.length === 0) {
      setErrorMsg("Enregistrez d'abord au moins une phrase avant de copier le texte.");
      return;
    }
    await navigator.clipboard.writeText(buildTxtContent(cues));
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleDownloadSrt = () => {
    if (cues.length === 0) {
      setErrorMsg("Enregistrez d'abord au moins une phrase avant d'exporter en .SRT.");
      return;
    }
    downloadTextFile(
      `sous-titres-${new Date().toISOString().slice(0, 10)}.srt`,
      buildSrtContent(cues, bilingualSubtitles)
    );
  };

  const handleSaveToHistory = () => {
    if (cues.length === 0) {
      setErrorMsg("Enregistrez d'abord au moins une phrase avant de sauvegarder la session.");
      return;
    }
    const firstLine = cues[0]?.translated || cues[0]?.original || "Session audio";
    const title = firstLine.length > 48 ? `${firstLine.slice(0, 48)}…` : firstLine;
    onSaveSession({
      id: `${Date.now()}`,
      title,
      createdAt: Date.now(),
      mode,
      sourceLang,
      targetLang,
      durationSec: elapsedSec || Math.ceil(cues[cues.length - 1]?.endSec || 0),
      cues,
    });
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 2200);
  };

  const handleSelectVoice = (voice: VoicePersona) => {
    setSelectedVoiceId(voice.id);
    try {
      localStorage.setItem("ozzylive_voice_persona_v1", voice.id);
    } catch {
      // Ignore
    }
  };

  const handleSpeakCue = async (text: string) => {
    if (!text.trim()) return;
    if (!navigator.onLine) {
      speakWithDeviceVoice(text, targetLangRef.current, 1, activeVoice.gender);
      return;
    }
    try {
      const resp = await fetch("/api/tts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text,
          voiceName: activeVoice.geminiVoice,
          voiceStyle: activeVoice.stylePrompt,
          speakerName: activeVoice.displayName,
        }),
      });
      if (!resp.ok) {
        speakWithDeviceVoice(text, targetLangRef.current, 1, activeVoice.gender);
        return;
      }
      const data = (await resp.json()) as { audioBase64?: string };
      if (data.audioBase64) {
        const audio = new Audio(`data:audio/wav;base64,${data.audioBase64}`);
        void audio.play();
      } else {
        speakWithDeviceVoice(text, targetLangRef.current, 1, activeVoice.gender);
      }
    } catch {
      speakWithDeviceVoice(text, targetLangRef.current, 1, activeVoice.gender);
    }
  };

  const latestCue = cues[cues.length - 1];
  const liveBannerOriginal = activeOriginal || latestCue?.original || "";
  const liveBannerTranslated = activeTranslated || latestCue?.translated || "";

  return (
    <div className="space-y-4 lg:space-y-6">
      {/* Error Alert */}
      {errorMsg && (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-2xl border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/40 px-4 py-3 text-sm text-rose-800 dark:text-rose-200"
        >
          <AlertCircle className="w-5 h-5 shrink-0 mt-0.5 text-rose-600 dark:text-rose-400" />
          <div className="flex-1">{errorMsg}</div>
          <button
            type="button"
            onClick={() => setErrorMsg(null)}
            className="text-xs font-medium underline whitespace-nowrap shrink-0"
          >
            Fermer
          </button>
        </div>
      )}

      {/* Desktop 2-Column Workspace / Mobile Stacked Ergonomic Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 lg:gap-6 items-start">
        {/* Left/Primary Stage: Language Bar + Live Subtitles Stage + Mic Controls */}
        <div className="lg:col-span-8 flex flex-col gap-4">
          {/* Compact Language Pair & Mode Switcher */}
          <section className="bg-white dark:bg-[#131722] rounded-2xl border border-slate-200/80 dark:border-slate-800/80 p-3.5 sm:p-4 space-y-3">
            {/* Segmented Mode Control */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div
                role="tablist"
                aria-label="Mode audio"
                className="inline-flex p-1 bg-slate-100 dark:bg-slate-800/80 rounded-xl w-full sm:w-auto"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={mode === "translate"}
                  disabled={isRecording || isConnecting}
                  onClick={() => setMode("translate")}
                  className={`flex-1 sm:flex-initial min-h-[40px] px-3.5 py-2 rounded-lg text-xs sm:text-sm font-medium transition-colors whitespace-nowrap shrink-0 flex items-center justify-center gap-2 ${
                    mode === "translate"
                      ? "bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm"
                      : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
                  } disabled:opacity-60`}
                >
                  <Languages className="w-4 h-4 shrink-0" />
                  <span>Traduction vocale</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={mode === "transcribe"}
                  disabled={isRecording || isConnecting}
                  onClick={() => setMode("transcribe")}
                  className={`flex-1 sm:flex-initial min-h-[40px] px-3.5 py-2 rounded-lg text-xs sm:text-sm font-medium transition-colors whitespace-nowrap shrink-0 flex items-center justify-center gap-2 ${
                    mode === "transcribe"
                      ? "bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm"
                      : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
                  } disabled:opacity-60`}
                >
                  <Captions className="w-4 h-4 shrink-0" />
                  <span>Sous-titrage auto</span>
                </button>
              </div>

              <div className="flex items-center gap-3 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums ml-auto">
                {(!isOnline || isOfflineMode) && (
                  <span className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-400 font-sans font-medium">
                    <WifiOff className="w-3.5 h-3.5" />
                    <span>Hors-ligne</span>
                  </span>
                )}
                <span>{isRecording ? "En direct" : isConnecting ? "Connexion" : "Prêt"}</span>
                <span aria-hidden="true">·</span>
                <span>{formatDuration(elapsedSec)}</span>
              </div>
            </div>

            {/* Source -> Target Selector */}
            <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 sm:gap-3">
              <label className="block">
                <span className="sr-only">Langue source</span>
                <select
                  aria-label="Langue parlée"
                  disabled={isRecording || isConnecting || mode === "translate"}
                  value={mode === "translate" ? "auto" : sourceLang}
                  onChange={(e) => setSourceLang(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm font-medium text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600 disabled:opacity-65"
                >
                  {SOURCE_LANGUAGES.map((lang) => (
                    <option key={lang.code} value={lang.code}>
                      {lang.label}
                    </option>
                  ))}
                </select>
              </label>

              <button
                type="button"
                aria-label="Inverser les langues"
                disabled={isRecording || isConnecting}
                onClick={handleSwapLanguages}
                className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:text-blue-600 dark:hover:text-blue-400 transition-colors disabled:opacity-50"
              >
                <ArrowLeftRight className="w-4 h-4" />
              </button>

              <label className="block">
                <span className="sr-only">Langue cible</span>
                <select
                  aria-label="Langue de traduction"
                  disabled={isRecording || isConnecting}
                  value={targetLang}
                  onChange={(e) => setTargetLang(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm font-medium text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600 disabled:opacity-65"
                >
                  {TARGET_LANGUAGES.map((lang) => (
                    <option key={lang.code} value={lang.code}>
                      {lang.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          </section>

          {/* Live Subtitles & Translation Teleprompter Stage */}
          <section className="bg-white dark:bg-[#131722] rounded-2xl border border-slate-200/80 dark:border-slate-800/80 flex flex-col overflow-hidden">
            {/* Stage Toolbar */}
            <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-slate-100 dark:border-slate-800/80">
              <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                <span className="font-medium text-slate-900 dark:text-slate-100">
                  Sous-titres en direct
                </span>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">{cues.length} répliques</span>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setIsFullscreenCaptions(true)}
                  aria-label="Afficher les sous-titres en plein écran"
                  className="min-h-[38px] px-2.5 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-1.5 whitespace-nowrap shrink-0"
                >
                  <Maximize2 className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Plein écran</span>
                </button>
                {cues.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setCues([])}
                    aria-label="Effacer la transcription"
                    className="min-h-[38px] px-2.5 rounded-lg text-xs font-medium text-slate-500 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 flex items-center gap-1 whitespace-nowrap shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>

            {/* Scrollable Conversation / Subtitle History */}
            <div className="h-[280px] sm:h-[340px] lg:h-[380px] overflow-y-auto px-4 py-4 space-y-4">
              {cues.length === 0 && !activeOriginal && !activeTranslated ? (
                <div className="h-full flex flex-col items-center justify-center text-center max-w-sm mx-auto space-y-2">
                  <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                    Appuyez sur le micro pour démarrer
                  </p>
                  <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 leading-relaxed">
                    {mode === "translate"
                      ? `Parlez librement : la voix et les sous-titres sont traduits en temps réel vers ${getLanguageLabel(
                          targetLang
                        )}.`
                      : "Les paroles captées apparaissent instantanément en sous-titres synchronisés."}
                  </p>
                </div>
              ) : (
                <>
                  {cues.map((cue) => (
                    <div
                      key={cue.id}
                      className="pb-3.5 border-b border-slate-100 dark:border-slate-800/60 last:border-none"
                    >
                      <div className="flex items-center justify-between gap-2 mb-1">
                        <span className="text-[11px] font-mono tabular-nums text-slate-400 dark:text-slate-500">
                          {formatDuration(cue.startSec)}
                        </span>
                        {(cue.translated || cue.original) && (
                          <button
                            type="button"
                            onClick={() =>
                              void handleSpeakCue(cue.translated || cue.original)
                            }
                            aria-label="Écouter cette réplique"
                            className="p-1.5 rounded-lg text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                          >
                            <Volume2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                      {bilingualSubtitles && cue.original && (
                        <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mb-1">
                          {cue.original}
                        </p>
                      )}
                      <p
                        className={`font-medium text-slate-900 dark:text-slate-100 ${SUBTITLE_SIZE_CLASSES[subtitleSize]}`}
                      >
                        {cue.translated || cue.original}
                      </p>
                    </div>
                  ))}
                  <div ref={feedEndRef} />
                </>
              )}
            </div>

            {/* Active Live Caption Strip (Always readable at bottom of stage) */}
            <div className="bg-slate-950 text-white px-4 py-4 sm:px-5 sm:py-5 border-t border-slate-800">
              <div className="flex items-center justify-between gap-3 mb-2">
                <span className="text-[11px] font-medium text-slate-400">
                  {isRecording
                    ? activeOriginal || activeTranslated
                      ? "Sous-titrage actif"
                      : "À l'écoute…"
                    : "Aperçu sous-titre"}
                </span>
                <span className="text-[11px] font-mono tabular-nums text-slate-400">
                  {getLanguageLabel(targetLang)}
                </span>
              </div>
              {bilingualSubtitles && liveBannerOriginal && (
                <p className="text-xs sm:text-sm text-slate-300 mb-1.5 line-clamp-2">
                  {liveBannerOriginal}
                </p>
              )}
              <p
                className={`font-semibold tracking-tight text-white min-h-[2.25rem] ${SUBTITLE_SIZE_CLASSES[subtitleSize]}`}
              >
                {liveBannerTranslated ||
                  liveBannerOriginal ||
                  "Les sous-titres en temps réel s'afficheront ici…"}
              </p>
            </div>
          </section>

          {/* Primary Thumb-Zone Mic & Waveform Dock */}
          <section className="bg-white dark:bg-[#131722] rounded-2xl border border-slate-200/80 dark:border-slate-800/80 p-4 flex flex-col sm:flex-row items-center gap-4">
            <button
              type="button"
              onClick={handleToggleMic}
              className={`w-full sm:w-auto min-h-[52px] px-6 py-3 rounded-xl font-semibold text-sm flex items-center justify-center gap-2.5 transition-all active:scale-[0.98] whitespace-nowrap shrink-0 ${
                isRecording
                  ? "bg-rose-600 hover:bg-rose-700 text-white"
                  : isConnecting
                  ? "bg-slate-800 text-white opacity-90"
                  : "bg-blue-600 hover:bg-blue-700 text-white"
              }`}
            >
              {isRecording ? (
                <>
                  <Square className="w-4 h-4 fill-current" />
                  <span>Arrêter la capture</span>
                </>
              ) : isConnecting ? (
                <span>Connexion en cours…</span>
              ) : (
                <>
                  <Mic className="w-5 h-5" />
                  <span>
                    {mode === "translate" ? "Traduire en direct" : "Lancer les sous-titres"}
                  </span>
                </>
              )}
            </button>

            <div className="flex-1 w-full h-11 flex items-center px-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-100 dark:border-slate-800">
              <canvas
                ref={canvasRef}
                aria-label="Niveau sonore du microphone"
                className="w-full h-9 block"
              />
            </div>

            {mode === "translate" && (
              <button
                type="button"
                onClick={() => setVoiceOutputEnabled((v) => !v)}
                aria-pressed={voiceOutputEnabled}
                aria-label={
                  voiceOutputEnabled ? "Couper la voix traduite" : "Activer la voix traduite"
                }
                className={`w-full sm:w-auto min-h-[44px] px-4 py-2 rounded-xl border text-xs sm:text-sm font-medium flex items-center justify-center gap-2 transition-colors whitespace-nowrap shrink-0 ${
                  voiceOutputEnabled
                    ? "border-blue-200 dark:border-blue-900 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300"
                    : "border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-400"
                }`}
              >
                {voiceOutputEnabled ? (
                  <>
                    <Volume2 className="w-4 h-4" />
                    <span>Voix active</span>
                  </>
                ) : (
                  <>
                    <VolumeX className="w-4 h-4" />
                    <span>Muet (texte)</span>
                  </>
                )}
              </button>
            )}
          </section>
        </div>

        {/* Right Sidebar: Subtitle Preferences & Export */}
        <aside className="lg:col-span-4 space-y-4">
          <section className="bg-white dark:bg-[#131722] rounded-2xl border border-slate-200/80 dark:border-slate-800/80 p-4 sm:p-5 space-y-4">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Options de sous-titrage
            </h2>

            <div className="space-y-3">
              <label className="flex items-center justify-between gap-3 cursor-pointer min-h-[44px]">
                <span className="text-sm text-slate-700 dark:text-slate-300">
                  Sous-titres bilingues (original + traduit)
                </span>
                <input
                  type="checkbox"
                  checked={bilingualSubtitles}
                  onChange={(e) => setBilingualSubtitles(e.target.checked)}
                  className="w-5 h-5 accent-blue-600 rounded"
                />
              </label>

              {mode === "transcribe" && (
                <label className="flex items-center justify-between gap-3 cursor-pointer min-h-[44px]">
                  <span className="text-sm text-slate-700 dark:text-slate-300">
                    Traduire automatiquement chaque phrase
                  </span>
                  <input
                    type="checkbox"
                    checked={autoTranslateCaptions}
                    onChange={(e) => setAutoTranslateCaptions(e.target.checked)}
                    className="w-5 h-5 accent-blue-600 rounded"
                  />
                </label>
              )}

              <div className="pt-1">
                <span className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-2">
                  Taille des sous-titres
                </span>
                <div className="grid grid-cols-4 gap-1.5 p-1 bg-slate-100 dark:bg-slate-800/80 rounded-xl">
                  {(["sm", "md", "lg", "xl"] as SubtitleSize[]).map((size) => (
                    <button
                      key={size}
                      type="button"
                      onClick={() => setSubtitleSize(size)}
                      className={`min-h-[38px] rounded-lg text-xs font-semibold uppercase transition-colors ${
                        subtitleSize === size
                          ? "bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm"
                          : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
                      }`}
                    >
                      {size}
                    </button>
                  ))}
                </div>
              </div>

              <div className="pt-1">
                <VoiceCountryPicker
                  selectedVoiceId={selectedVoiceId}
                  onSelectVoice={handleSelectVoice}
                  label="Voix de lecture (Pays · Fille / Garçon)"
                />
              </div>
            </div>
          </section>

          <section className="bg-white dark:bg-[#131722] rounded-2xl border border-slate-200/80 dark:border-slate-800/80 p-4 sm:p-5 space-y-3">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Exporter la session
            </h2>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={handleDownloadSrt}
                className="min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs sm:text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center justify-center gap-2 whitespace-nowrap"
              >
                <Download className="w-4 h-4 shrink-0" />
                <span>Fichier .SRT</span>
              </button>

              <button
                type="button"
                onClick={() => void handleCopyAll()}
                className="min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs sm:text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center justify-center gap-2 whitespace-nowrap"
              >
                {copied ? (
                  <>
                    <Check className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span>Copié</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-4 h-4 shrink-0" />
                    <span>Copier texte</span>
                  </>
                )}
              </button>
            </div>

            <button
              type="button"
              onClick={handleSaveToHistory}
              className="w-full min-h-[44px] px-4 py-2 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-sm font-medium hover:opacity-90 flex items-center justify-center gap-2 transition-opacity whitespace-nowrap"
            >
              {savedNotice ? (
                <>
                  <Check className="w-4 h-4 shrink-0" />
                  <span>Enregistré dans l'historique</span>
                </>
              ) : (
                <>
                  <BookmarkPlus className="w-4 h-4 shrink-0" />
                  <span>Enregistrer la session</span>
                </>
              )}
            </button>
          </section>
        </aside>
      </div>

      {/* Cinema Fullscreen Auto-Subtitles Modal */}
      {isFullscreenCaptions && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Sous-titres en plein écran"
          className="fixed inset-0 z-50 bg-black text-white flex flex-col justify-between p-5 sm:p-8"
        >
          <div className="flex items-center justify-between gap-4">
            <div className="text-xs sm:text-sm text-slate-400 font-mono tabular-nums">
              <span>{getLanguageLabel(targetLang)}</span>
              <span className="mx-2">·</span>
              <span>{formatDuration(elapsedSec)}</span>
            </div>
            <button
              type="button"
              onClick={() => setIsFullscreenCaptions(false)}
              className="min-h-[44px] px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-xs sm:text-sm font-medium flex items-center gap-2 whitespace-nowrap shrink-0"
            >
              <Minimize2 className="w-4 h-4" />
              <span>Quitter plein écran</span>
            </button>
          </div>

          <div className="my-auto max-w-4xl mx-auto w-full text-center space-y-6 py-6">
            {bilingualSubtitles && liveBannerOriginal && (
              <p className="text-lg sm:text-2xl text-slate-400 font-normal leading-relaxed">
                {liveBannerOriginal}
              </p>
            )}
            <p className="text-3xl sm:text-5xl font-bold tracking-tight text-white leading-tight text-balance">
              {liveBannerTranslated ||
                liveBannerOriginal ||
                "En attente de parole…"}
            </p>
          </div>

          <div className="flex items-center justify-center gap-3 pb-safe">
            <button
              type="button"
              onClick={handleToggleMic}
              className={`min-h-[52px] px-7 py-3 rounded-xl font-semibold text-sm flex items-center gap-2.5 whitespace-nowrap ${
                isRecording
                  ? "bg-rose-600 hover:bg-rose-700 text-white"
                  : "bg-blue-600 hover:bg-blue-700 text-white"
              }`}
            >
              {isRecording ? (
                <>
                  <Square className="w-4 h-4 fill-current" />
                  <span>Arrêter</span>
                </>
              ) : (
                <>
                  <Mic className="w-5 h-5" />
                  <span>Démarrer l'écoute</span>
                </>
              )}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
