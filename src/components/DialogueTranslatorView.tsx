import React, { useEffect, useRef, useState } from "react";
import {
  Upload,
  Mic,
  Square,
  Send,
  ArrowLeftRight,
  Download,
  Copy,
  Check,
  Volume2,
  BookmarkPlus,
  Loader2,
  AlertCircle,
  Trash2,
  Play,
  Captions,
  Radio,
  RotateCcw,
  Share2,
  Info,
  X,
  FolderOpen,
  MonitorSpeaker,
  MessageCircle,
  Headphones,
} from "lucide-react";
import { DialogueMessage, SavedSession } from "../types";
import {
  TARGET_LANGUAGES,
  buildSrtContent,
  buildTxtContent,
  downloadTextFile,
  formatDuration,
  getLanguageLabel,
} from "../constants/languages";
import {
  base64ToAudioBlobUrl,
  useBackgroundAudio,
} from "../utils/backgroundAudio";
import {
  clearDialogueMessagesOffline,
  loadDialogueMessagesOffline,
  saveDialogueMessageOffline,
  saveTranslationMemory,
} from "../utils/offlineStore";
import {
  OFFLINE_PHRASEBOOK,
  speakWithDeviceVoice,
  translateOffline,
} from "../utils/offlineTranslator";
import { useOnlineStatus } from "../hooks/useOnlineStatus";
import { VoiceCountryPicker } from "./VoiceCountryPicker";
import { VoicePersona, getVoicePersonaById } from "../constants/voices";

interface DialogueTranslatorViewProps {
  onSaveSession: (session: SavedSession) => void;
}

const STORAGE_VOICE_KEY = "ozzylive_voice_persona_v1";

const DEMO_SAMPLE_BY_LANG: Record<string, string> = {
  en: "Hey! Sorry I missed your call earlier. Are we still meeting tonight around seven near the station?",
  es: "¡Hola! Perdona que no pude contestar antes. ¿Nos vemos esta noche a las siete cerca de la estación?",
  de: "Hallo! Tut mir leid, dass ich vorhin nicht rangegangen bin. Treffen wir uns heute Abend um sieben?",
  it: "Ciao! Scusa se non ho risposto prima. Ci vediamo stasera alle sette vicino alla stazione?",
  pt: "Olá! Desculpa não ter atendido antes. Ainda nos encontramos hoje à noite às sete?",
  ar: "مرحبا! آسف لم أتمكن من الرد عليك سابقا. هل ما زلنا على موعدنا الليلة في السابعة؟",
  fr: "Salut ! Désolé de ne pas avoir répondu plus tôt. On se retrouve toujours ce soir vers dix-neuf heures ?",
};

export const DialogueTranslatorView: React.FC<DialogueTranslatorViewProps> = ({
  onSaveSession,
}) => {
  const [langA, setLangA] = useState<string>("fr"); // Vous
  const [langB, setLangB] = useState<string>("en"); // Interlocuteur Facebook
  const [selectedVoiceId, setSelectedVoiceId] = useState<string>(() => {
    try {
      return localStorage.getItem(STORAGE_VOICE_KEY) || "FR-F-1";
    } catch {
      return "FR-F-1";
    }
  });
  const activeVoice = getVoicePersonaById(selectedVoiceId);
  const [showSubtitles, setShowSubtitles] = useState<boolean>(true);
  const [autoPlayReply, setAutoPlayReply] = useState<boolean>(true);

  const [messages, setMessages] = useState<DialogueMessage[]>([]);
  const [activeInputSender, setActiveInputSender] = useState<"A" | "B">("B");
  const [textDraft, setTextDraft] = useState<string>("");
  const [liveDraftTranslation, setLiveDraftTranslation] = useState<string>("");
  const [isTranslatingDraft, setIsTranslatingDraft] = useState<boolean>(false);
  const [liveCopied, setLiveCopied] = useState<boolean>(false);

  const [recordingFor, setRecordingFor] = useState<"A" | "B" | null>(null);
  const [bgListenStatus, setBgListenStatus] = useState<{
    phase: "waiting" | "capturing";
    elapsedSec: number;
    level: number;
  } | null>(null);
  const [isProcessing, setIsProcessing] = useState<boolean>(false);
  const [processingLabel, setProcessingLabel] = useState<string>("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [noticeMsg, setNoticeMsg] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState<boolean>(false);
  const [importModalSender, setImportModalSender] = useState<"A" | "B" | null>(null);

  const fileInputARef = useRef<HTMLInputElement | null>(null);
  const fileInputBRef = useRef<HTMLInputElement | null>(null);
  const anyFileInputARef = useRef<HTMLInputElement | null>(null);
  const anyFileInputBRef = useRef<HTMLInputElement | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const recordStartRef = useRef<number>(0);
  const liveDraftCacheRef = useRef<Map<string, string>>(new Map());
  const bgListenCtxRef = useRef<AudioContext | null>(null);
  const bgListenIntervalRef = useRef<number | null>(null);
  const bgListenStreamRef = useRef<MediaStream | null>(null);
  const bgListenAbortRef = useRef<boolean>(false);
  const processAudioRef = useRef<
    ((sender: "A" | "B", blob: Blob, fileName: string) => Promise<void>) | null
  >(null);

  const isOnline = useOnlineStatus();
  const bgAudio = useBackgroundAudio();

  const cleanupBgListenResources = () => {
    if (bgListenIntervalRef.current !== null) {
      window.clearInterval(bgListenIntervalRef.current);
      bgListenIntervalRef.current = null;
    }
    if (bgListenCtxRef.current && bgListenCtxRef.current.state !== "closed") {
      void bgListenCtxRef.current.close().catch(() => {});
    }
    bgListenCtxRef.current = null;
    if (bgListenStreamRef.current) {
      bgListenStreamRef.current.getTracks().forEach((t) => t.stop());
      bgListenStreamRef.current = null;
    }
    setBgListenStatus(null);
  };

  useEffect(() => {
    let mounted = true;
    void loadDialogueMessagesOffline().then((loaded) => {
      if (mounted && loaded.length > 0) {
        setMessages(loaded);
      }
    });
    return () => {
      mounted = false;
      cleanupBgListenResources();
    };
  }, []);

  // Google Translate-style live typing translation as user writes
  useEffect(() => {
    const clean = textDraft.trim();
    if (!clean) {
      setLiveDraftTranslation("");
      setIsTranslatingDraft(false);
      return;
    }

    const sourceCode = activeInputSender === "A" ? langA : langB;
    const targetCode = activeInputSender === "A" ? langB : langA;
    const cacheKey = `${sourceCode}:${targetCode}:${clean}`;

    const cached = liveDraftCacheRef.current.get(cacheKey);
    if (cached !== undefined) {
      setLiveDraftTranslation(cached);
      setIsTranslatingDraft(false);
      return;
    }

    if (sourceCode === targetCode) {
      setLiveDraftTranslation(clean);
      setIsTranslatingDraft(false);
      return;
    }

    const controller = new AbortController();
    setIsTranslatingDraft(true);

    const timerId = window.setTimeout(async () => {
      try {
        const resp = await fetch("/api/translate-text", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: controller.signal,
          body: JSON.stringify({
            text: clean,
            sourceLanguageName: getLanguageLabel(sourceCode),
            targetLanguageName: getLanguageLabel(targetCode),
          }),
        });
        if (!resp.ok) {
          throw new Error("HTTP error");
        }
        const data = (await resp.json()) as { translatedText?: string };
        const translated = (data.translatedText || "").trim();
        if (!controller.signal.aborted && translated) {
          if (liveDraftCacheRef.current.size > 100) {
            const firstKey = liveDraftCacheRef.current.keys().next().value;
            if (firstKey) liveDraftCacheRef.current.delete(firstKey);
          }
          liveDraftCacheRef.current.set(cacheKey, translated);
          setLiveDraftTranslation(translated);
          void saveTranslationMemory(clean, sourceCode, targetCode, translated);
        }
      } catch (err) {
        if (err instanceof Error && err.name === "AbortError") {
          return;
        }
        const offlineRes = await translateOffline(clean, sourceCode, targetCode);
        if (!controller.signal.aborted) {
          setLiveDraftTranslation(offlineRes.translatedText);
        }
      } finally {
        if (!controller.signal.aborted) {
          setIsTranslatingDraft(false);
        }
      }
    }, 300);

    return () => {
      window.clearTimeout(timerId);
      controller.abort();
    };
  }, [textDraft, activeInputSender, langA, langB]);

  // Receive audio or text shared from WhatsApp / Facebook via PWA Web Share Target
  useEffect(() => {
    let cancelled = false;
    const consumeSharedPayload = async () => {
      if (typeof caches === "undefined") return;
      try {
        const cache = await caches.open("ozzylive-shared-audio-v1");
        const audioMatch = await cache.match("/_shared-audio-payload");
        if (audioMatch && !cancelled) {
          const blob = await audioMatch.blob();
          const rawName = audioMatch.headers.get("X-Shared-Filename");
          const fileName = rawName ? decodeURIComponent(rawName) : "vocal-partage.ogg";
          await cache.delete("/_shared-audio-payload");
          if (window.location.search.includes("shared=")) {
            window.history.replaceState({}, "", "/");
          }
          if (blob.size > 0 && processAudioRef.current) {
            void processAudioRef.current("B", blob, fileName);
          }
          return;
        }
        const textMatch = await cache.match("/_shared-text-payload");
        if (textMatch && !cancelled) {
          const sharedText = await textMatch.text();
          await cache.delete("/_shared-text-payload");
          if (window.location.search.includes("shared=")) {
            window.history.replaceState({}, "", "/");
          }
          if (sharedText.trim()) {
            setActiveInputSender("B");
            setTextDraft(sharedText.trim());
          }
        }
      } catch {
        // Ignore unavailable CacheStorage
      }
    };

    void consumeSharedPayload();
    window.addEventListener("focus", consumeSharedPayload);
    return () => {
      cancelled = true;
      window.removeEventListener("focus", consumeSharedPayload);
    };
  }, []);

  const showTempNotice = (msg: string) => {
    setNoticeMsg(msg);
    setTimeout(() => setNoticeMsg(null), 2600);
  };

  const blobToBase64 = (blob: Blob): Promise<string> =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => {
        const res = typeof reader.result === "string" ? reader.result : "";
        resolve(res.split(",")[1] || "");
      };
      reader.onerror = () => reject(new Error("Lecture du fichier audio impossible."));
      reader.readAsDataURL(blob);
    });

  const getBlobDuration = (url: string): Promise<number> =>
    new Promise((resolve) => {
      let settled = false;
      const done = (val: number) => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timer);
        resolve(val);
      };
      const timer = window.setTimeout(() => done(8), 1500);
      const audio = new Audio(url);
      audio.onloadedmetadata = () => {
        done(Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : 8);
      };
      audio.onerror = () => done(8);
    });

  const postJsonWithRetry = async <T,>(
    url: string,
    body: Record<string, unknown>,
    maxRetries = 2
  ): Promise<T> => {
    let lastError: Error | null = null;
    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      try {
        const resp = await fetch(url, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        });
        const rawText = await resp.text();
        let parsed: (T & { error?: string }) | null = null;
        try {
          parsed = rawText ? (JSON.parse(rawText) as T & { error?: string }) : null;
        } catch {
          parsed = null;
        }

        if (!resp.ok) {
          const isRetryableStatus =
            resp.status === 502 || resp.status === 503 || resp.status === 504;
          if (attempt < maxRetries && isRetryableStatus) {
            await new Promise((r) => setTimeout(r, 700 * (attempt + 1)));
            continue;
          }
          throw new Error(
            parsed?.error ||
              `Erreur serveur (${resp.status}). Vérifiez la connexion et réessayez.`
          );
        }

        if (!parsed) {
          throw new Error("Réponse invalide reçue du serveur.");
        }
        return parsed;
      } catch (err) {
        const isFetchFailure =
          err instanceof TypeError ||
          (err instanceof Error &&
            (err.name === "AbortError" ||
              err.message.toLowerCase().includes("failed to fetch") ||
              err.message.toLowerCase().includes("network")));
        if (attempt < maxRetries && isFetchFailure) {
          await new Promise((r) => setTimeout(r, 700 * (attempt + 1)));
          continue;
        }
        lastError =
          err instanceof Error
            ? err
            : new Error("Impossible de joindre le serveur de traduction.");
        if (attempt >= maxRetries) {
          throw lastError;
        }
      }
    }
    throw (
      lastError ||
      new Error("Impossible de joindre le serveur de traduction.")
    );
  };

  const processAudioForSender = async (
    sender: "A" | "B",
    blob: Blob,
    fileName: string
  ) => {
    setErrorMsg(null);
    setIsProcessing(true);
    const sourceCode = sender === "A" ? langA : langB;
    const targetCode = sender === "A" ? langB : langA;
    setProcessingLabel(
      sender === "B"
        ? `Transcription et traduction du vocal reçu vers ${getLanguageLabel(targetCode)}…`
        : `Traduction de votre vocal vers ${getLanguageLabel(targetCode)}…`
    );

    try {
      const originalAudioUrl = URL.createObjectURL(blob);
      const [audioBase64, durationSec] = await Promise.all([
        blobToBase64(blob),
        getBlobDuration(originalAudioUrl),
      ]);

      // Step 1: Fast transcription + translation without waiting on TTS in the same HTTP call
      const data = await postJsonWithRetry<{
        detectedLanguage?: string;
        fullTranscript: string;
        fullTranslation: string;
        segments?: Array<{
          startSec: number;
          endSec: number;
          original: string;
          translated: string;
        }>;
      }>("/api/transcribe-audio", {
        audioBase64,
        mimeType: blob.type || "audio/webm",
        fileName,
        sourceLanguageName: getLanguageLabel(sourceCode),
        targetLanguageName: getLanguageLabel(targetCode),
        durationSeconds: durationSec,
        generateVoiceReply: false,
      });

      const msgId = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const newMsg: DialogueMessage = {
        id: msgId,
        sender,
        sourceLangCode: sourceCode,
        targetLangCode: targetCode,
        detectedLanguage: data.detectedLanguage,
        originalText: data.fullTranscript,
        translatedText: data.fullTranslation,
        originalAudioUrl,
        segments: Array.isArray(data.segments) ? data.segments : [],
        durationSec: Math.round(durationSec),
        createdAt: Date.now(),
      };

      setMessages((prev) => [...prev, newMsg]);
      void saveDialogueMessageOffline(newMsg, blob);
      void saveTranslationMemory(
        data.fullTranscript,
        sourceCode,
        targetCode,
        data.fullTranslation
      );

      // Step 2: Generate human voice reply in a separate fast request
      if (data.fullTranslation?.trim()) {
        setProcessingLabel(`Génération de la voix (${activeVoice.displayName})…`);
        try {
          const ttsData = await postJsonWithRetry<{
            audioBase64?: string;
            mimeType?: string;
          }>("/api/tts", {
            text: data.fullTranslation.trim(),
            voiceName: activeVoice.geminiVoice,
            voiceStyle: activeVoice.stylePrompt,
            speakerName: activeVoice.displayName,
          });

          if (ttsData.audioBase64) {
            const translatedAudioUrl = base64ToAudioBlobUrl(
              ttsData.audioBase64,
              ttsData.mimeType || "audio/wav"
            );
            setMessages((prev) =>
              prev.map((m) =>
                m.id === msgId ? { ...m, translatedAudioUrl } : m
              )
            );
            void saveDialogueMessageOffline({ ...newMsg, translatedAudioUrl }, blob);

            if (autoPlayReply) {
              bgAudio.playForFacebook(
                {
                  id: msgId,
                  title: newMsg.translatedText.slice(0, 60),
                  subtitle: `${getLanguageLabel(sourceCode)} → ${getLanguageLabel(targetCode)}`,
                  audioUrl: translatedAudioUrl,
                },
                0
              );
            }
          }
        } catch {
          if (autoPlayReply) {
            speakWithDeviceVoice(
              data.fullTranslation,
              targetCode,
              bgAudio.playbackRate,
              activeVoice.gender
            );
          }
          showTempNotice(
            "Texte traduit affiché (synthèse vocale serveur temporairement indisponible)."
          );
        }
      }
    } catch (err) {
      const msg =
        err instanceof Error && err.message
          ? err.message
          : "Connexion impossible au serveur de traduction. Vérifiez votre connexion Internet et réessayez.";
      setErrorMsg(
        msg.toLowerCase().includes("failed to fetch") ||
          msg.toLowerCase().includes("network")
          ? "Connexion au serveur interrompue pendant l'envoi. Vérifiez Internet et réessayez."
          : msg
      );
    } finally {
      setIsProcessing(false);
      setProcessingLabel("");
    }
  };

  processAudioRef.current = processAudioForSender;

  const handleUploadFile = (
    sender: "A" | "B",
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setImportModalSender(null);
    void processAudioForSender(sender, file, file.name);
  };

  const handleCaptureTabAudio = async (sender: "A" | "B") => {
    setImportModalSender(null);
    if (!navigator.mediaDevices?.getDisplayMedia) {
      setErrorMsg(
        "La capture audio d'onglet n'est pas disponible sur ce navigateur. Utilisez « Capter au micro » pendant la lecture du vocal."
      );
      return;
    }
    try {
      setErrorMsg(null);
      const displayStream = await navigator.mediaDevices.getDisplayMedia({
        video: true,
        audio: true,
      });
      const audioTracks = displayStream.getAudioTracks();
      if (audioTracks.length === 0) {
        displayStream.getTracks().forEach((t) => t.stop());
        setErrorMsg(
          "Aucune piste audio partagée. Cochez « Partager aussi l'audio de l'onglet » puis réessayez."
        );
        return;
      }
      const audioOnlyStream = new MediaStream(audioTracks);
      const mimeType = MediaRecorder.isTypeSupported("audio/webm")
        ? "audio/webm"
        : "audio/mp4";
      const recorder = new MediaRecorder(audioOnlyStream, { mimeType });
      chunksRef.current = [];
      recordStartRef.current = Date.now();

      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };
      recorder.onstop = () => {
        displayStream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(chunksRef.current, { type: mimeType });
        if (blob.size >= 200) {
          void processAudioForSender(
            sender,
            blob,
            `capture-ecran-${sender}-${Date.now()}.webm`
          );
        }
      };

      audioTracks[0].onended = () => {
        if (recorder.state !== "inactive") {
          recorder.stop();
        }
        setRecordingFor(null);
      };

      mediaRecorderRef.current = recorder;
      recorder.start();
      setRecordingFor(sender);
      showTempNotice(
        "Capture audio en cours — lancez le vocal sur Facebook/WhatsApp Web puis cliquez sur Arrêter."
      );
    } catch {
      setErrorMsg(
        "Capture d'onglet annulée ou non supportée sur cet appareil. Utilisez « Capter au micro » ou le partage depuis WhatsApp."
      );
    }
  };

  const stopBackgroundListen = (shouldTranslate = true) => {
    bgListenAbortRef.current = !shouldTranslate;
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
      mediaRecorderRef.current.stop();
    } else {
      cleanupBgListenResources();
    }
  };

  const startFacebookBackgroundListen = async (sender: "A" | "B" = "B") => {
    if (bgListenStatus !== null) {
      stopBackgroundListen(true);
      return;
    }

    if (recordingFor !== null) {
      if (
        mediaRecorderRef.current &&
        mediaRecorderRef.current.state !== "inactive"
      ) {
        mediaRecorderRef.current.stop();
      }
      setRecordingFor(null);
    }

    setImportModalSender(null);
    setErrorMsg(null);
    bgListenAbortRef.current = false;

    try {
      // Disable echo cancellation & noise suppression so the mic can hear Facebook speaker playback cleanly
      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: false,
            noiseSuppression: false,
            autoGainControl: true,
          },
        });
      } catch {
        stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      }
      bgListenStreamRef.current = stream;

      const mimeType = MediaRecorder.isTypeSupported("audio/webm")
        ? "audio/webm"
        : MediaRecorder.isTypeSupported("audio/mp4")
        ? "audio/mp4"
        : "";
      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);

      chunksRef.current = [];
      const startedAt = Date.now();
      let speechDetected = false;
      let consecutiveVoiceTicks = 0;
      let lastVoiceAt = startedAt;
      let stoppedByWaitTimeout = false;
      let interruptedByOs = false;

      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      const audioCtx = AudioCtx ? new AudioCtx() : null;
      if (audioCtx) {
        bgListenCtxRef.current = audioCtx;
        if (audioCtx.state === "suspended") {
          void audioCtx.resume().catch(() => {});
        }
      }
      const analyser = audioCtx ? audioCtx.createAnalyser() : null;
      if (audioCtx && analyser) {
        analyser.fftSize = 512;
        const source = audioCtx.createMediaStreamSource(stream);
        source.connect(analyser);
      }
      const dataArr = analyser
        ? new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount))
        : null;

      const primaryTrack = stream.getAudioTracks()[0];
      if (primaryTrack) {
        primaryTrack.onended = () => {
          if (!bgListenAbortRef.current && recorder.state !== "inactive") {
            interruptedByOs = true;
            recorder.stop();
          }
        };
      }

      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };

      recorder.onstop = () => {
        const finalType = recorder.mimeType || mimeType || "audio/webm";
        const recordedChunks = [...chunksRef.current];
        cleanupBgListenResources();

        if (bgListenAbortRef.current) {
          return;
        }
        if (stoppedByWaitTimeout) {
          setErrorMsg(
            "Aucun vocal détecté pendant 20 secondes. Lancez le vocal Facebook juste après avoir activé l'écoute, ou utilisez l'écran partagé."
          );
          return;
        }

        const blob = new Blob(recordedChunks, { type: finalType });
        if (interruptedByOs && (!speechDetected || blob.size < 500)) {
          setErrorMsg(
            "Le système a suspendu le micro en quittant OzzyLive (fréquent sur iPhone/iOS). Utilisez l'écran partagé Android ou écoutez depuis un autre appareil."
          );
          return;
        }
        if (blob.size < 400) {
          setErrorMsg(
            "Audio capturé trop court. Rejouez le vocal Facebook sur haut-parleur puis réessayez."
          );
          return;
        }

        void processAudioForSender(
          sender,
          blob,
          `facebook-ecoute-${Date.now()}.webm`
        );
      };

      mediaRecorderRef.current = recorder;
      recorder.start(250);
      setBgListenStatus({ phase: "waiting", elapsedSec: 0, level: 0 });

      bgListenIntervalRef.current = window.setInterval(() => {
        if (recorder.state === "inactive") return;

        let rms = 0;
        if (analyser && dataArr) {
          analyser.getByteTimeDomainData(dataArr);
          let sumSq = 0;
          for (let i = 0; i < dataArr.length; i++) {
            const centered = (dataArr[i] - 128) / 128;
            sumSq += centered * centered;
          }
          rms = Math.sqrt(sumSq / dataArr.length);
        }

        const now = Date.now();
        const elapsedSec = Math.floor((now - startedAt) / 1000);
        const level = Math.min(100, Math.round(rms * 420));

        if (rms >= 0.022) {
          consecutiveVoiceTicks += 1;
          lastVoiceAt = now;
          if (!speechDetected && consecutiveVoiceTicks >= 2) {
            speechDetected = true;
          }
        } else {
          consecutiveVoiceTicks = 0;
        }

        if (!speechDetected && now - startedAt >= 20000) {
          stoppedByWaitTimeout = true;
          recorder.stop();
          return;
        }

        if (
          speechDetected &&
          now - lastVoiceAt >= 2600 &&
          now - startedAt >= 2000
        ) {
          recorder.stop();
          return;
        }

        if (now - startedAt >= 60000) {
          recorder.stop();
          return;
        }

        setBgListenStatus({
          phase: speechDetected ? "capturing" : "waiting",
          elapsedSec,
          level,
        });
      }, 150);
    } catch {
      cleanupBgListenResources();
      setErrorMsg(
        "Microphone indisponible ou non autorisé pour l'écoute en arrière-plan."
      );
    }
  };

  const handleToggleRecord = async (sender: "A" | "B") => {
    if (bgListenStatus !== null) {
      stopBackgroundListen(false);
    }

    if (recordingFor === sender) {
      mediaRecorderRef.current?.stop();
      setRecordingFor(null);
      return;
    }

    if (recordingFor !== null) {
      mediaRecorderRef.current?.stop();
      setRecordingFor(null);
    }

    try {
      setErrorMsg(null);
      let stream: MediaStream;
      if (sender === "B") {
        // Speaker capture from Facebook needs echo cancellation disabled
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            audio: {
              echoCancellation: false,
              noiseSuppression: false,
              autoGainControl: true,
            },
          });
        } catch {
          stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        }
      } else {
        stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      }
      const mimeType = MediaRecorder.isTypeSupported("audio/webm")
        ? "audio/webm"
        : MediaRecorder.isTypeSupported("audio/mp4")
        ? "audio/mp4"
        : "";
      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);
      chunksRef.current = [];
      recordStartRef.current = Date.now();

      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };
      recorder.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        const resolvedType = recorder.mimeType || mimeType || "audio/webm";
        const ext = resolvedType.includes("mp4") ? "m4a" : "webm";
        const blob = new Blob(chunksRef.current, { type: resolvedType });
        if (blob.size < 200) {
          setErrorMsg("Enregistrement trop court. Maintenez ou parlez quelques secondes.");
          return;
        }
        void processAudioForSender(
          sender,
          blob,
          `vocal-${sender}-${Date.now()}.${ext}`
        );
      };

      mediaRecorderRef.current = recorder;
      recorder.start(250);
      setRecordingFor(sender);
    } catch {
      setErrorMsg(
        "Microphone indisponible ou non autorisé. Vous pouvez importer un fichier audio ou saisir un message."
      );
    }
  };

  const handleTranslateTextDirect = async (
    sender: "A" | "B",
    clean: string,
    sourceCode: string,
    targetCode: string
  ) => {
    setErrorMsg(null);
    setIsProcessing(true);
    setProcessingLabel(`Traduction et génération vocale vers ${getLanguageLabel(targetCode)}…`);

    const commitOfflineMessage = async () => {
      const { translatedText } = await translateOffline(clean, sourceCode, targetCode);
      const newMsg: DialogueMessage = {
        id: `${Date.now()}`,
        sender,
        sourceLangCode: sourceCode,
        targetLangCode: targetCode,
        detectedLanguage: "Hors-ligne",
        originalText: clean,
        translatedText,
        segments: [
          {
            startSec: 0,
            endSec: 4,
            original: clean,
            translated: translatedText,
          },
        ],
        durationSec: 4,
        createdAt: Date.now(),
      };
      setMessages((prev) => [...prev, newMsg]);
      void saveDialogueMessageOffline(newMsg);
      setTextDraft("");
      if (autoPlayReply) {
        speakWithDeviceVoice(
          translatedText,
          targetCode,
          bgAudio.playbackRate,
          activeVoice.gender
        );
      }
    };

    try {
      const cacheKey = `${sourceCode}:${targetCode}:${clean}`;
      const cachedLive = liveDraftCacheRef.current.get(cacheKey);
      let translatedText = cachedLive || "";

      if (!translatedText) {
        const trData = await postJsonWithRetry<{ translatedText?: string }>(
          "/api/translate-text",
          {
            text: clean,
            sourceLanguageName: getLanguageLabel(sourceCode),
            targetLanguageName: getLanguageLabel(targetCode),
          }
        );
        translatedText = (trData.translatedText || clean).trim();
        liveDraftCacheRef.current.set(cacheKey, translatedText);
      }

      void saveTranslationMemory(clean, sourceCode, targetCode, translatedText);

      let translatedAudioUrl: string | undefined;
      try {
        const ttsData = await postJsonWithRetry<{
          audioBase64?: string;
          mimeType?: string;
        }>("/api/tts", {
          text: translatedText,
          voiceName: activeVoice.geminiVoice,
          voiceStyle: activeVoice.stylePrompt,
          speakerName: activeVoice.displayName,
        });
        translatedAudioUrl = ttsData.audioBase64
          ? base64ToAudioBlobUrl(
              ttsData.audioBase64,
              ttsData.mimeType || "audio/wav"
            )
          : undefined;
      } catch {
        // Text translation succeeded; allow device voice fallback if TTS fails
      }

      const newMsg: DialogueMessage = {
        id: `${Date.now()}`,
        sender,
        sourceLangCode: sourceCode,
        targetLangCode: targetCode,
        originalText: clean,
        translatedText,
        translatedAudioUrl,
        segments: [
          {
            startSec: 0,
            endSec: 4,
            original: clean,
            translated: translatedText,
          },
        ],
        durationSec: 4,
        createdAt: Date.now(),
      };

      setMessages((prev) => [...prev, newMsg]);
      void saveDialogueMessageOffline(newMsg);
      setTextDraft("");

      if (autoPlayReply && translatedAudioUrl) {
        bgAudio.playForFacebook(
          {
            id: newMsg.id,
            title: newMsg.translatedText.slice(0, 60),
            subtitle: `${getLanguageLabel(sourceCode)} → ${getLanguageLabel(targetCode)}`,
            audioUrl: translatedAudioUrl,
          },
          0
        );
      }
    } catch {
      // Automatic seamless fallback to offline engine if network drops
      await commitOfflineMessage();
    } finally {
      setIsProcessing(false);
      setProcessingLabel("");
    }
  };

  const handleSendTextMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = textDraft.trim();
    if (!clean) {
      showTempNotice("Écrivez un message à traduire en audio.");
      return;
    }
    const sender = activeInputSender;
    const sourceCode = sender === "A" ? langA : langB;
    const targetCode = sender === "A" ? langB : langA;
    await handleTranslateTextDirect(sender, clean, sourceCode, targetCode);
  };

  const handleRunDemoFacebookVoice = async () => {
    setErrorMsg(null);
    setIsProcessing(true);
    setProcessingLabel(
      `Simulation d'un vocal Facebook en ${getLanguageLabel(langB)} et traduction vers ${getLanguageLabel(
        langA
      )}…`
    );

    try {
      const sampleText =
        DEMO_SAMPLE_BY_LANG[langB] ||
        `Hello! I just sent you a voice message in ${getLanguageLabel(
          langB
        )}. Let me know if you can understand me!`;

      // 1. Generate realistic sample voice audio as if received from Facebook Messenger
      const sampleTts = await fetch("/api/tts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: sampleText, voiceName: "Kore" }),
      });
      const sampleData = (await sampleTts.json()) as {
        audioBase64?: string;
        error?: string;
      };
      if (!sampleTts.ok || !sampleData.audioBase64) {
        setErrorMsg(sampleData.error || "Impossible de générer l'audio de démonstration.");
        return;
      }

      const byteChars = atob(sampleData.audioBase64);
      const byteArr = new Uint8Array(byteChars.length);
      for (let i = 0; i < byteChars.length; i++) {
        byteArr[i] = byteChars.charCodeAt(i);
      }
      const blob = new Blob([byteArr], { type: "audio/wav" });
      await processAudioForSender("B", blob, "vocal-facebook-exemple.wav");
    } catch {
      setErrorMsg("Erreur lors de l'exemple vocal.");
      setIsProcessing(false);
      setProcessingLabel("");
    }
  };

  const handleSwapLanguages = () => {
    const prevA = langA;
    setLangA(langB);
    setLangB(prevA);
  };

  const buildAllCues = () => {
    let cursor = 0;
    return messages.map((m, idx) => {
      const dur = Math.max(2, m.durationSec || 4);
      const cue = {
        id: `${m.id}-${idx}`,
        startSec: cursor,
        endSec: cursor + dur,
        original: `${m.sender === "A" ? "Vous" : "Contact"}: ${m.originalText}`,
        translated: m.translatedText,
        timestamp: m.createdAt,
        isFinal: true,
      };
      cursor += dur;
      return cue;
    });
  };

  const handleExportSrt = () => {
    if (messages.length === 0) {
      showTempNotice("Traduisez au moins un message audio avant d'exporter en .SRT.");
      return;
    }
    downloadTextFile(
      `dialogue-facebook-${new Date().toISOString().slice(0, 10)}.srt`,
      buildSrtContent(buildAllCues(), true)
    );
  };

  const handleExportTxt = () => {
    if (messages.length === 0) {
      showTempNotice("Traduisez au moins un message audio avant d'exporter en .TXT.");
      return;
    }
    downloadTextFile(
      `dialogue-facebook-${new Date().toISOString().slice(0, 10)}.txt`,
      buildTxtContent(buildAllCues())
    );
  };

  const handleSave = () => {
    if (messages.length === 0) {
      showTempNotice("Ajoutez d'abord un message audio ou texte pour enregistrer la conversation.");
      return;
    }
    const cues = buildAllCues();
    const totalSec = cues.reduce((acc, c) => acc + (c.endSec - c.startSec), 0);
    onSaveSession({
      id: `${Date.now()}`,
      title: `Dialogue ${getLanguageLabel(langA)} ↔ ${getLanguageLabel(langB)}`,
      createdAt: Date.now(),
      mode: "dialogue",
      sourceLang: langA,
      targetLang: langB,
      durationSec: totalSec,
      cues,
    });
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 2200);
  };

  const handleSelectVoice = (voice: VoicePersona) => {
    setSelectedVoiceId(voice.id);
    try {
      localStorage.setItem(STORAGE_VOICE_KEY, voice.id);
    } catch {
      // Ignore storage error
    }
  };

  const handleCopyMessage = async (msg: DialogueMessage) => {
    await navigator.clipboard.writeText(msg.translatedText);
    setCopiedId(msg.id);
    setTimeout(() => setCopiedId(null), 1800);
  };

  const handleShareToMessagingApp = async (msg: DialogueMessage) => {
    if (!msg.translatedAudioUrl) return;
    try {
      const resp = await fetch(msg.translatedAudioUrl);
      const blob = await resp.blob();
      const fileName = `vocal-traduit-${msg.targetLangCode}.wav`;
      const file = new File([blob], fileName, { type: "audio/wav" });

      if (
        typeof navigator !== "undefined" &&
        typeof navigator.share === "function" &&
        (!navigator.canShare || navigator.canShare({ files: [file] }))
      ) {
        await navigator.share({
          files: [file],
          title: `Vocal traduit (${getLanguageLabel(msg.targetLangCode)})`,
          text: msg.translatedText,
        });
        return;
      }

      // Desktop/unsupported browser fallback: trigger direct .wav download
      const link = document.createElement("a");
      link.href = msg.translatedAudioUrl;
      link.download = fileName;
      document.body.appendChild(link);
      link.click();
      link.remove();
      showTempNotice(
        "Fichier .WAV téléchargé — joignez-le directement dans WhatsApp ou Facebook Messenger."
      );
    } catch (err) {
      if (err instanceof Error && err.name === "AbortError") {
        return;
      }
      showTempNotice(
        "Utilisez le bouton .WAV pour enregistrer l'audio et l'envoyer dans WhatsApp ou Facebook."
      );
    }
  };

  return (
    <div className="space-y-4 lg:space-y-5">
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
            className="text-xs font-medium underline whitespace-nowrap"
          >
            Fermer
          </button>
        </div>
      )}

      {noticeMsg && (
        <div
          role="status"
          className="rounded-xl border border-blue-200 dark:border-blue-900 bg-blue-50 dark:bg-blue-950/40 px-4 py-2.5 text-xs sm:text-sm text-blue-800 dark:text-blue-200"
        >
          {noticeMsg}
        </div>
      )}

      {/* Hidden File Pickers for Sender A & Sender B */}
      <input
        ref={fileInputBRef}
        type="file"
        accept="audio/*,.mp4,.m4a,.aac,.ogg,.oga,.opus,.mp3,.wav,.webm,.3gp,.amr"
        onChange={(e) => handleUploadFile("B", e)}
        className="hidden"
      />
      <input
        ref={anyFileInputBRef}
        type="file"
        accept="*/*"
        onChange={(e) => handleUploadFile("B", e)}
        className="hidden"
      />
      <input
        ref={fileInputARef}
        type="file"
        accept="audio/*,.mp4,.m4a,.aac,.ogg,.oga,.opus,.mp3,.wav,.webm,.3gp,.amr"
        onChange={(e) => handleUploadFile("A", e)}
        className="hidden"
      />
      <input
        ref={anyFileInputARef}
        type="file"
        accept="*/*"
        onChange={(e) => handleUploadFile("A", e)}
        className="hidden"
      />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Main Column: Language Pair + Conversation Feed + Quick Composer */}
        <div className="lg:col-span-8 space-y-4">
          {/* Interlocutors Language Header */}
          <section className="bg-white dark:bg-[#131722] rounded-2xl border border-slate-200/80 dark:border-slate-800/80 p-4 space-y-3">
            <div className="grid grid-cols-[1fr_auto_1fr] items-end gap-2 sm:gap-3">
              <div>
                <span className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                  Vous (Interlocuteur A)
                </span>
                <select
                  aria-label="Votre langue"
                  value={langA}
                  onChange={(e) => setLangA(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm font-medium text-slate-900 dark:text-slate-100"
                >
                  {TARGET_LANGUAGES.map((l) => (
                    <option key={l.code} value={l.code}>
                      {l.label}
                    </option>
                  ))}
                </select>
              </div>

              <button
                type="button"
                aria-label="Inverser les langues A et B"
                onClick={handleSwapLanguages}
                className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:text-blue-600 dark:hover:text-blue-400 transition-colors"
              >
                <ArrowLeftRight className="w-4 h-4" />
              </button>

              <div>
                <span className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                  Contact Facebook (B)
                </span>
                <select
                  aria-label="Langue du contact Facebook"
                  value={langB}
                  onChange={(e) => setLangB(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm font-medium text-slate-900 dark:text-slate-100"
                >
                  {TARGET_LANGUAGES.map((l) => (
                    <option key={l.code} value={l.code}>
                      {l.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Dual Speaker Capture / Import Buttons */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
              {/* Contact B -> Vous A */}
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200/70 dark:border-slate-800 space-y-2">
                <div className="text-xs font-medium text-slate-700 dark:text-slate-300">
                  Vocal reçu de Facebook ({getLanguageLabel(langB)} → {getLanguageLabel(langA)})
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={isProcessing}
                    onClick={() => setImportModalSender("B")}
                    className="min-h-[44px] px-3 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold flex items-center justify-center gap-1.5 disabled:opacity-50 whitespace-nowrap"
                  >
                    <Upload className="w-4 h-4 shrink-0" />
                    <span>Importer vocal</span>
                  </button>
                  <button
                    type="button"
                    disabled={isProcessing}
                    onClick={() => void handleToggleRecord("B")}
                    className={`min-h-[44px] px-3 py-2 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors ${
                      recordingFor === "B"
                        ? "bg-rose-600 text-white"
                        : "border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-700"
                    }`}
                  >
                    {recordingFor === "B" ? (
                      <>
                        <Square className="w-3.5 h-3.5 fill-current shrink-0" />
                        <span>Arrêter</span>
                      </>
                    ) : (
                      <>
                        <Mic className="w-4 h-4 shrink-0" />
                        <span>Capter micro</span>
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    disabled={isProcessing}
                    onClick={() => void startFacebookBackgroundListen("B")}
                    className={`col-span-2 min-h-[42px] px-3 py-2 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors disabled:opacity-50 ${
                      bgListenStatus !== null
                        ? "bg-emerald-600 hover:bg-emerald-700 text-white"
                        : "border border-emerald-200 dark:border-emerald-900/70 bg-emerald-50/80 dark:bg-emerald-950/35 text-emerald-800 dark:text-emerald-200 hover:bg-emerald-100 dark:hover:bg-emerald-950/60"
                    }`}
                  >
                    {bgListenStatus !== null ? (
                      <>
                        <Square className="w-3.5 h-3.5 fill-current shrink-0" />
                        <span>Traduire le vocal écouté</span>
                      </>
                    ) : (
                      <>
                        <Headphones className="w-4 h-4 shrink-0" />
                        <span>Écoute Facebook auto (arrière-plan)</span>
                      </>
                    )}
                  </button>
                </div>
              </div>

              {/* Vous A -> Contact B */}
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200/70 dark:border-slate-800 space-y-2">
                <div className="text-xs font-medium text-slate-700 dark:text-slate-300">
                  Votre réponse vocale ({getLanguageLabel(langA)} → {getLanguageLabel(langB)})
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={isProcessing}
                    onClick={() => void handleToggleRecord("A")}
                    className={`min-h-[44px] px-3 py-2 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors ${
                      recordingFor === "A"
                        ? "bg-rose-600 text-white"
                        : "bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:opacity-90"
                    }`}
                  >
                    {recordingFor === "A" ? (
                      <>
                        <Square className="w-3.5 h-3.5 fill-current shrink-0" />
                        <span>Envoyer vocal</span>
                      </>
                    ) : (
                      <>
                        <Mic className="w-4 h-4 shrink-0" />
                        <span>Parler (A)</span>
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    disabled={isProcessing}
                    onClick={() => setImportModalSender("A")}
                    className="min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-700 text-xs font-semibold flex items-center justify-center gap-1.5 disabled:opacity-50 whitespace-nowrap"
                  >
                    <Upload className="w-4 h-4 shrink-0" />
                    <span>Fichier (A)</span>
                  </button>
                </div>
              </div>
            </div>

            <VoiceCountryPicker
              selectedVoiceId={selectedVoiceId}
              onSelectVoice={handleSelectVoice}
              label="Voix des traductions audio (Pays · Fille / Garçon)"
            />
          </section>

          {/* Background Facebook Auto-Listen Live Status Banner */}
          {bgListenStatus && (
            <div className="bg-emerald-950 text-white rounded-2xl border border-emerald-800 px-4 py-3.5 flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0 flex-1 space-y-1.5">
                <div className="flex items-center gap-2 text-xs font-semibold text-emerald-300">
                  <Headphones className="w-4 h-4 shrink-0" />
                  <span>
                    {bgListenStatus.phase === "waiting"
                      ? `En attente du vocal Facebook (${formatDuration(
                          bgListenStatus.elapsedSec
                        )})`
                      : `Vocal Facebook détecté — arrêt auto à la fin (${formatDuration(
                          bgListenStatus.elapsedSec
                        )})`}
                  </span>
                </div>
                <p className="text-xs text-emerald-100/90">
                  {bgListenStatus.phase === "waiting"
                    ? "Basculez sur Facebook Messenger et lancez la lecture du vocal sur haut-parleur."
                    : "Écoute en cours… Dès que le vocal se termine, la traduction démarre."}
                </p>
                <div className="w-full max-w-xs h-1.5 rounded-full bg-emerald-900 overflow-hidden">
                  <div
                    className="h-full bg-emerald-400 transition-all duration-150"
                    style={{ width: `${Math.max(4, bgListenStatus.level)}%` }}
                  />
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => stopBackgroundListen(true)}
                  className="min-h-[38px] px-3 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-slate-950 text-xs font-semibold whitespace-nowrap"
                >
                  Traduire maintenant
                </button>
                <button
                  type="button"
                  onClick={() => stopBackgroundListen(false)}
                  className="min-h-[38px] px-3 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-medium whitespace-nowrap"
                >
                  Annuler
                </button>
              </div>
            </div>
          )}

          {/* Processing Indicator */}
          {isProcessing && (
            <div className="bg-white dark:bg-[#131722] rounded-2xl border border-blue-200 dark:border-blue-900/60 px-4 py-3.5 flex items-center gap-3 text-sm text-slate-700 dark:text-slate-200">
              <Loader2 className="w-5 h-5 animate-spin text-blue-600 shrink-0" />
              <span>{processingLabel || "Traitement audio en cours…"}</span>
            </div>
          )}

          {/* Background Playback / Facebook Countdown Status Banner */}
          {(bgAudio.status === "countdown" ||
            bgAudio.status === "playing" ||
            bgAudio.status === "keepalive" ||
            bgAudio.audioError) && (
            <div className="bg-slate-950 text-white rounded-2xl border border-slate-800 px-4 py-3.5 flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0 flex-1 space-y-0.5">
                <div className="text-xs font-semibold text-blue-400">
                  {bgAudio.status === "countdown"
                    ? `Lecture dans ${bgAudio.countdownLeft}s — Ouvrez Facebook et maintenez le micro`
                    : bgAudio.status === "playing"
                    ? "Lecture arrière-plan en cours…"
                    : bgAudio.status === "keepalive"
                    ? "Session arrière-plan active (contrôles disponibles en notification)"
                    : "Attention"}
                </div>
                <p className="text-xs text-slate-300 truncate">
                  {bgAudio.audioError || bgAudio.activeTrack?.title}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {bgAudio.activeTrack && bgAudio.status !== "countdown" && (
                  <button
                    type="button"
                    onClick={bgAudio.replayActive}
                    className="min-h-[38px] px-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Rejouer</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={bgAudio.stopAll}
                  className="min-h-[38px] px-3 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-medium whitespace-nowrap"
                >
                  Arrêter
                </button>
              </div>
            </div>
          )}

          {/* Bilingual Conversation Feed */}
          <section className="bg-white dark:bg-[#131722] rounded-2xl border border-slate-200/80 dark:border-slate-800/80 overflow-hidden flex flex-col">
            <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
              <span className="text-xs sm:text-sm font-semibold text-slate-900 dark:text-slate-100">
                Fil de conversation traduit ({messages.length})
              </span>
              {messages.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setMessages([]);
                    void clearDialogueMessagesOffline();
                  }}
                  className="min-h-[36px] px-2.5 rounded-lg text-xs font-medium text-slate-500 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 flex items-center gap-1.5 whitespace-nowrap"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Effacer</span>
                </button>
              )}
            </div>

            <div className="min-h-[280px] max-h-[440px] overflow-y-auto p-4 space-y-4">
              {messages.length === 0 ? (
                <div className="py-8 text-center max-w-lg mx-auto space-y-4">
                  <div className="space-y-2">
                    <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                      Traduisez vos messages vocaux Facebook dans les deux sens
                    </p>
                    <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 leading-relaxed">
                      {isOnline
                        ? "Importez un audio envoyé par votre interlocuteur pour obtenir les sous-titres et la voix traduite, puis enregistrez ou tapez votre réponse dans sa langue."
                        : "Mode hors-ligne actif : dictez, saisissez ou choisissez une phrase rapide ci-dessous pour la traduire et la lire avec la voix de votre appareil."}
                    </p>
                  </div>

                  {isOnline && (
                    <button
                      type="button"
                      disabled={isProcessing}
                      onClick={() => void handleRunDemoFacebookVoice()}
                      className="min-h-[44px] px-4 py-2 rounded-xl border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 text-xs sm:text-sm font-medium inline-flex items-center gap-2 hover:bg-blue-100 dark:hover:bg-blue-950/70 transition-colors disabled:opacity-50"
                    >
                      <Play className="w-4 h-4 shrink-0" />
                      <span>Tester avec un vocal Facebook d&apos;exemple</span>
                    </button>
                  )}

                  <div className="pt-2 space-y-2">
                    <span className="block text-[11px] font-medium text-slate-400 dark:text-slate-500">
                      Phrases rapides disponibles hors-ligne
                    </span>
                    <div className="flex flex-wrap justify-center gap-1.5">
                      {OFFLINE_PHRASEBOOK.slice(0, 4).map((entry, idx) => {
                        const text =
                          entry[langA as keyof typeof entry] || entry.fr;
                        return (
                          <button
                            key={idx}
                            type="button"
                            onClick={() =>
                              void handleTranslateTextDirect("A", text, langA, langB)
                            }
                            className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-xs text-slate-700 dark:text-slate-300 hover:border-blue-500 transition-colors"
                          >
                            {text}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              ) : (
                messages.map((msg) => {
                  const isYou = msg.sender === "A";
                  return (
                    <div
                      key={msg.id}
                      className={`flex flex-col ${isYou ? "items-end" : "items-start"}`}
                    >
                      <div
                        className={`w-full sm:max-w-[88%] rounded-2xl p-4 border space-y-2.5 ${
                          isYou
                            ? "bg-blue-50/60 dark:bg-blue-950/25 border-blue-200/80 dark:border-blue-900/60"
                            : "bg-slate-50 dark:bg-slate-900/70 border-slate-200/80 dark:border-slate-800"
                        }`}
                      >
                        {/* Clean inline metadata */}
                        <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                          <span className="font-medium text-slate-700 dark:text-slate-300">
                            {isYou ? "Vous (A)" : "Contact Facebook (B)"} ·{" "}
                            {msg.detectedLanguage || getLanguageLabel(msg.sourceLangCode)} →{" "}
                            {getLanguageLabel(msg.targetLangCode)}
                          </span>
                          <span className="font-mono tabular-nums">
                            {formatDuration(msg.durationSec)}
                          </span>
                        </div>

                        {/* Auto-Subtitles (Original) */}
                        {showSubtitles && msg.originalText && (
                          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 leading-relaxed">
                            {msg.originalText}
                          </p>
                        )}

                        {/* Translated Message */}
                        <p className="text-sm sm:text-base font-semibold text-slate-900 dark:text-white leading-relaxed">
                          {msg.translatedText}
                        </p>

                        {/* Playable Translated Voice & Background Facebook Trigger */}
                        <div className="pt-1 flex flex-wrap items-center gap-2">
                          {msg.translatedAudioUrl ? (
                            <>
                              <button
                                type="button"
                                onClick={() => void handleShareToMessagingApp(msg)}
                                className="min-h-[38px] px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap"
                              >
                                <Share2 className="w-3.5 h-3.5 shrink-0" />
                                <span>Envoyer (WhatsApp / FB)</span>
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  bgAudio.playForFacebook({
                                    id: msg.id,
                                    title: msg.translatedText.slice(0, 60),
                                    subtitle: `${getLanguageLabel(
                                      msg.sourceLangCode
                                    )} → ${getLanguageLabel(msg.targetLangCode)}`,
                                    audioUrl: msg.translatedAudioUrl!,
                                  })
                                }
                                className="min-h-[38px] px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap"
                              >
                                <Radio className="w-3.5 h-3.5 shrink-0" />
                                <span>
                                  {bgAudio.delaySeconds > 0
                                    ? `Lecture différée (${bgAudio.delaySeconds}s)`
                                    : "Jouer en arrière-plan"}
                                </span>
                              </button>
                              <audio
                                controls
                                src={msg.translatedAudioUrl}
                                className="h-9 max-w-full flex-1 min-w-[170px]"
                              />
                              <a
                                href={msg.translatedAudioUrl}
                                download={`vocal-traduit-${msg.targetLangCode}.wav`}
                                className="min-h-[38px] px-3 py-1.5 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 flex items-center gap-1.5 whitespace-nowrap"
                              >
                                <Download className="w-3.5 h-3.5" />
                                <span>.WAV</span>
                              </a>
                            </>
                          ) : (
                            <button
                              type="button"
                              onClick={() => {
                                const delay = bgAudio.delaySeconds;
                                if (delay > 0) {
                                  showTempNotice(
                                    `Lecture vocale hors-ligne dans ${delay}s — passez sur Facebook.`
                                  );
                                  window.setTimeout(() => {
                                    speakWithDeviceVoice(
                                      msg.translatedText,
                                      msg.targetLangCode,
                                      bgAudio.playbackRate,
                                      activeVoice.gender
                                    );
                                  }, delay * 1000);
                                } else {
                                  speakWithDeviceVoice(
                                    msg.translatedText,
                                    msg.targetLangCode,
                                    bgAudio.playbackRate,
                                    activeVoice.gender
                                  );
                                }
                              }}
                              className="min-h-[38px] px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap"
                            >
                              <Volume2 className="w-3.5 h-3.5 shrink-0" />
                              <span>
                                {bgAudio.delaySeconds > 0
                                  ? `Voix appareil (${bgAudio.delaySeconds}s)`
                                  : "Lire (voix appareil)"}
                              </span>
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => void handleCopyMessage(msg)}
                            className="min-h-[38px] px-3 py-1.5 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 flex items-center gap-1.5 whitespace-nowrap"
                          >
                            {copiedId === msg.id ? (
                              <>
                                <Check className="w-3.5 h-3.5 text-emerald-600" />
                                <span>Copié</span>
                              </>
                            ) : (
                              <>
                                <Copy className="w-3.5 h-3.5" />
                                <span>Copier</span>
                              </>
                            )}
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* Quick Google-Translate-Style Live Text Translator & Voice Composer */}
            <form
              onSubmit={(e) => void handleSendTextMessage(e)}
              className="p-3.5 border-t border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/40 space-y-2.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="inline-flex p-1 rounded-xl bg-slate-200/70 dark:bg-slate-800 shrink-0">
                  <button
                    type="button"
                    onClick={() => setActiveInputSender("A")}
                    className={`min-h-[36px] px-3 rounded-lg text-xs font-medium whitespace-nowrap ${
                      activeInputSender === "A"
                        ? "bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm"
                        : "text-slate-600 dark:text-slate-400"
                    }`}
                  >
                    Vous ({getLanguageLabel(langA)})
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveInputSender("B")}
                    className={`min-h-[36px] px-3 rounded-lg text-xs font-medium whitespace-nowrap ${
                      activeInputSender === "B"
                        ? "bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm"
                        : "text-slate-600 dark:text-slate-400"
                    }`}
                  >
                    Contact ({getLanguageLabel(langB)})
                  </button>
                </div>

                <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  {getLanguageLabel(activeInputSender === "A" ? langA : langB)} →{" "}
                  {getLanguageLabel(activeInputSender === "A" ? langB : langA)}
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                {/* Source Text Input */}
                <div className="relative flex flex-col rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 focus-within:ring-2 focus-within:ring-blue-600">
                  <textarea
                    rows={2}
                    value={textDraft}
                    onChange={(e) => setTextDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && !e.shiftKey) {
                        e.preventDefault();
                        if (textDraft.trim() && !isProcessing) {
                          const sender = activeInputSender;
                          const sourceCode = sender === "A" ? langA : langB;
                          const targetCode = sender === "A" ? langB : langA;
                          void handleTranslateTextDirect(
                            sender,
                            textDraft.trim(),
                            sourceCode,
                            targetCode
                          );
                        }
                      }
                    }}
                    placeholder={
                      activeInputSender === "A"
                        ? `Écrivez en ${getLanguageLabel(langA)} — traduction en direct…`
                        : `Écrivez ou collez en ${getLanguageLabel(langB)} — traduction en direct…`
                    }
                    className="w-full resize-none bg-transparent px-3.5 py-2.5 pr-9 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none"
                  />
                  {textDraft && (
                    <button
                      type="button"
                      aria-label="Effacer le texte"
                      onClick={() => {
                        setTextDraft("");
                        setLiveDraftTranslation("");
                      }}
                      className="absolute top-2 right-2 w-7 h-7 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}
                </div>

                {/* Live Instant Translation Output (Google Translate style) */}
                <div className="flex flex-col justify-between rounded-xl border border-blue-200/80 dark:border-blue-900/60 bg-blue-50/60 dark:bg-blue-950/25 px-3.5 py-2.5 min-h-[72px] gap-2">
                  <div className="flex items-start justify-between gap-2">
                    <p
                      className={`text-sm leading-relaxed break-words flex-1 ${
                        liveDraftTranslation
                          ? "font-medium text-slate-900 dark:text-white"
                          : "text-slate-400 dark:text-slate-500"
                      }`}
                    >
                      {textDraft.trim()
                        ? liveDraftTranslation ||
                          (isTranslatingDraft ? "Traduction en cours…" : "…")
                        : `Traduction instantanée en ${getLanguageLabel(
                            activeInputSender === "A" ? langB : langA
                          )}…`}
                    </p>
                    {isTranslatingDraft && (
                      <Loader2 className="w-4 h-4 animate-spin text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />
                    )}
                  </div>

                  <div className="flex items-center justify-end gap-1.5 flex-wrap">
                    {liveDraftTranslation && (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            const targetCode = activeInputSender === "A" ? langB : langA;
                            speakWithDeviceVoice(
                              liveDraftTranslation,
                              targetCode,
                              bgAudio.playbackRate,
                              activeVoice.gender
                            );
                          }}
                          className="min-h-[34px] px-2.5 rounded-lg border border-blue-200 dark:border-blue-800 bg-white dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 flex items-center gap-1 whitespace-nowrap"
                        >
                          <Volume2 className="w-3.5 h-3.5" />
                          <span>Écouter</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            void navigator.clipboard.writeText(liveDraftTranslation);
                            setLiveCopied(true);
                            setTimeout(() => setLiveCopied(false), 1600);
                          }}
                          className="min-h-[34px] px-2.5 rounded-lg border border-blue-200 dark:border-blue-800 bg-white dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 flex items-center gap-1 whitespace-nowrap"
                        >
                          {liveCopied ? (
                            <>
                              <Check className="w-3.5 h-3.5 text-emerald-600" />
                              <span>Copié</span>
                            </>
                          ) : (
                            <>
                              <Copy className="w-3.5 h-3.5" />
                              <span>Copier</span>
                            </>
                          )}
                        </button>
                      </>
                    )}
                    <button
                      type="submit"
                      disabled={isProcessing || !textDraft.trim()}
                      aria-label="Générer le message vocal traduit"
                      className="min-h-[34px] px-3 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold flex items-center justify-center gap-1.5 disabled:opacity-50 whitespace-nowrap"
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>Générer vocal</span>
                    </button>
                  </div>
                </div>
              </div>
            </form>
          </section>
        </div>

        {/* Right Sidebar: Background Facebook Mode, Voice Options & Export */}
        <aside className="lg:col-span-4 space-y-4">
          <section className="bg-white dark:bg-[#131722] rounded-2xl border border-slate-200/80 dark:border-slate-800/80 p-4 sm:p-5 space-y-4">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                WhatsApp &amp; Facebook (Arrière-plan)
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
                Pour éviter que WhatsApp ou Facebook ne bloque ou mette en pause l&apos;audio, utilisez <strong>Envoyer (WhatsApp / FB)</strong> ou activez le mode discret ci-dessous.
              </p>
            </div>

            <label className="flex items-start justify-between gap-3 cursor-pointer min-h-[44px]">
              <div className="space-y-0.5">
                <span className="block text-xs sm:text-sm font-medium text-slate-800 dark:text-slate-200">
                  Mode discret (sans lecteur système)
                </span>
                <span className="block text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
                  Joue via Web Audio sans MediaSession pour ne pas bloquer le micro WhatsApp au démarrage.
                </span>
              </div>
              <input
                type="checkbox"
                checked={bgAudio.stealthMode}
                onChange={(e) => bgAudio.setStealthMode(e.target.checked)}
                className="w-5 h-5 accent-blue-600 rounded mt-0.5 shrink-0"
              />
            </label>

            <div>
              <span className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-2">
                Délai avant lecture différée
              </span>
              <div className="grid grid-cols-4 gap-1.5 p-1 bg-slate-100 dark:bg-slate-800/80 rounded-xl">
                {[0, 3, 5, 8].map((sec) => (
                  <button
                    key={sec}
                    type="button"
                    onClick={() => bgAudio.setDelaySeconds(sec)}
                    className={`min-h-[38px] rounded-lg text-xs font-semibold transition-colors ${
                      bgAudio.delaySeconds === sec
                        ? "bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm"
                        : "text-slate-600 dark:text-slate-400"
                    }`}
                  >
                    {sec === 0 ? "0s" : `${sec}s`}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <span className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">
                  Répétition
                </span>
                <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 dark:bg-slate-800/80 rounded-xl">
                  {[1, 2].map((r) => (
                    <button
                      key={r}
                      type="button"
                      onClick={() => bgAudio.setRepeatCount(r)}
                      className={`min-h-[36px] rounded-lg text-xs font-semibold transition-colors ${
                        bgAudio.repeatCount === r
                          ? "bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm"
                          : "text-slate-600 dark:text-slate-400"
                      }`}
                    >
                      {r}x
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <span className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">
                  Vitesse
                </span>
                <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 dark:bg-slate-800/80 rounded-xl">
                  {[0.9, 1, 1.15].map((spd) => (
                    <button
                      key={spd}
                      type="button"
                      onClick={() => bgAudio.setPlaybackRate(spd)}
                      className={`min-h-[36px] rounded-lg text-[11px] font-semibold transition-colors ${
                        bgAudio.playbackRate === spd
                          ? "bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm"
                          : "text-slate-600 dark:text-slate-400"
                      }`}
                    >
                      {spd}x
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 p-3 flex items-start gap-2.5 text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed">
              <Info className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />
              <p>
                Sur certains téléphones Android/iOS, le système coupe automatiquement tout son d&apos;arrière-plan dès qu&apos;un micro WhatsApp enregistre (anti-écho matériel). Utilisez alors <strong>Envoyer (WhatsApp / FB)</strong> pour déposer le vocal directement sans micro.
              </p>
            </div>

            {!bgAudio.stealthMode && (
              <>
                <label className="flex items-center justify-between gap-3 cursor-pointer min-h-[44px]">
                  <span className="text-xs sm:text-sm text-slate-700 dark:text-slate-300">
                    Maintenir le contrôle audio en notification
                  </span>
                  <input
                    type="checkbox"
                    checked={bgAudio.keepAliveEnabled}
                    onChange={(e) => bgAudio.setKeepAliveEnabled(e.target.checked)}
                    className="w-5 h-5 accent-blue-600 rounded"
                  />
                </label>

                <button
                  type="button"
                  onClick={bgAudio.toggleKeepAliveSession}
                  className={`w-full min-h-[44px] px-3.5 py-2 rounded-xl border text-xs sm:text-sm font-medium flex items-center justify-center gap-2 transition-colors whitespace-nowrap ${
                    bgAudio.status === "keepalive"
                      ? "border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300"
                      : "border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                  }`}
                >
                  <Radio className="w-4 h-4 shrink-0" />
                  <span>
                    {bgAudio.status === "keepalive"
                      ? "Session notification active (Arrêter)"
                      : "Activer le lecteur en notification"}
                  </span>
                </button>
              </>
            )}
          </section>

          <section className="bg-white dark:bg-[#131722] rounded-2xl border border-slate-200/80 dark:border-slate-800/80 p-4 sm:p-5 space-y-4">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Sous-titres &amp; Synthèse vocale
            </h2>

            <label className="flex items-center justify-between gap-3 cursor-pointer min-h-[44px]">
              <span className="text-sm text-slate-700 dark:text-slate-300 flex items-center gap-2">
                <Captions className="w-4 h-4 text-slate-400" />
                <span>Afficher la transcription originale</span>
              </span>
              <input
                type="checkbox"
                checked={showSubtitles}
                onChange={(e) => setShowSubtitles(e.target.checked)}
                className="w-5 h-5 accent-blue-600 rounded"
              />
            </label>

            <label className="flex items-center justify-between gap-3 cursor-pointer min-h-[44px]">
              <span className="text-sm text-slate-700 dark:text-slate-300 flex items-center gap-2">
                <Volume2 className="w-4 h-4 text-slate-400" />
                <span>Lire automatiquement la traduction</span>
              </span>
              <input
                type="checkbox"
                checked={autoPlayReply}
                onChange={(e) => setAutoPlayReply(e.target.checked)}
                className="w-5 h-5 accent-blue-600 rounded"
              />
            </label>
          </section>

          <section className="bg-white dark:bg-[#131722] rounded-2xl border border-slate-200/80 dark:border-slate-800/80 p-4 sm:p-5 space-y-3">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Exporter l'échange
            </h2>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={handleExportSrt}
                className="min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs sm:text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center justify-center gap-2 whitespace-nowrap"
              >
                <Download className="w-4 h-4 shrink-0" />
                <span>Sous-titres .SRT</span>
              </button>

              <button
                type="button"
                onClick={handleExportTxt}
                className="min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs sm:text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center justify-center gap-2 whitespace-nowrap"
              >
                <Download className="w-4 h-4 shrink-0" />
                <span>Texte .TXT</span>
              </button>
            </div>

            <button
              type="button"
              onClick={handleSave}
              className="w-full min-h-[44px] px-4 py-2 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-sm font-medium hover:opacity-90 flex items-center justify-center gap-2 whitespace-nowrap"
            >
              {savedNotice ? (
                <>
                  <Check className="w-4 h-4 shrink-0" />
                  <span>Conversation enregistrée</span>
                </>
              ) : (
                <>
                  <BookmarkPlus className="w-4 h-4 shrink-0" />
                  <span>Sauvegarder dans l'historique</span>
                </>
              )}
            </button>
          </section>
        </aside>
      </div>

      {/* WhatsApp & Facebook Voice Import Modal */}
      {importModalSender && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Importer un vocal WhatsApp ou Facebook"
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/55 backdrop-blur-sm p-0 sm:p-4"
        >
          <div className="w-full sm:max-w-lg max-h-[90vh] flex flex-col rounded-t-2xl sm:rounded-2xl bg-white dark:bg-[#131722] border border-slate-200 dark:border-slate-800 overflow-hidden">
            <div className="px-4 sm:px-5 py-3.5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                  Récupérer un vocal WhatsApp ou Facebook
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Choisissez la méthode adaptée à votre application de messagerie.
                </p>
              </div>
              <button
                type="button"
                aria-label="Fermer"
                onClick={() => setImportModalSender(null)}
                className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-3.5">
              {/* Method 1: Direct Share from WhatsApp */}
              <div className="rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/70 dark:bg-emerald-950/30 p-3.5 space-y-1.5">
                <div className="flex items-center gap-2 text-xs sm:text-sm font-semibold text-emerald-900 dark:text-emerald-200">
                  <MessageCircle className="w-4 h-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                  <span>1. Depuis WhatsApp (Android) — Partage direct</span>
                </div>
                <p className="text-xs text-emerald-800 dark:text-emerald-300 leading-relaxed">
                  Installez OzzyLive via <strong>Télécharger l&apos;app</strong>. Ensuite, dans WhatsApp, restez appuyé sur le vocal → <strong>Partager</strong> → choisissez <strong>OzzyLive</strong> : la traduction démarre automatiquement sans chercher de fichier.
                </p>
              </div>

              {/* Method 2: Background auto-listen & capture for Facebook Messenger */}
              <div className="rounded-xl border border-blue-200 dark:border-blue-900/60 bg-blue-50/50 dark:bg-blue-950/25 p-3.5 space-y-2.5">
                <div className="flex items-center gap-2 text-xs sm:text-sm font-semibold text-slate-900 dark:text-white">
                  <Headphones className="w-4 h-4 shrink-0 text-blue-600 dark:text-blue-400" />
                  <span>2. Depuis Facebook Messenger — Écoute automatique</span>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                  Activez l&apos;écoute auto puis basculez sur Facebook et lancez le vocal sur haut-parleur : OzzyLive détecte la fin du message et le traduit automatiquement.
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                  Astuce : fonctionne sur Android (PWA installée ou écran partagé) et ordinateur. Sur iPhone/iOS, Apple coupe le micro dès qu&apos;on quitte l&apos;appli (utilisez un second appareil ou Messenger Web).
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => void startFacebookBackgroundListen(importModalSender)}
                    className="sm:col-span-2 min-h-[42px] px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center justify-center gap-2 whitespace-nowrap"
                  >
                    <Headphones className="w-4 h-4 shrink-0" />
                    <span>Écoute auto arrière-plan</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      const target = importModalSender;
                      setImportModalSender(null);
                      void handleToggleRecord(target);
                    }}
                    className={`${
                      typeof navigator !== "undefined" &&
                      Boolean(navigator.mediaDevices?.getDisplayMedia)
                        ? ""
                        : "sm:col-span-2"
                    } min-h-[42px] px-3 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold flex items-center justify-center gap-2 whitespace-nowrap`}
                  >
                    <Mic className="w-4 h-4 shrink-0" />
                    <span>Capter micro (manuel)</span>
                  </button>

                  {typeof navigator !== "undefined" &&
                    Boolean(navigator.mediaDevices?.getDisplayMedia) && (
                      <button
                        type="button"
                        onClick={() => void handleCaptureTabAudio(importModalSender)}
                        className="min-h-[42px] px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-700 text-xs font-semibold flex items-center justify-center gap-2 whitespace-nowrap"
                      >
                        <MonitorSpeaker className="w-4 h-4 shrink-0" />
                        <span>Audio d&apos;onglet</span>
                      </button>
                    )}
                </div>
              </div>

              {/* Method 3: Browse phone files (including hidden WhatsApp .opus) */}
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/50 p-3.5 space-y-2.5">
                <div className="flex items-center gap-2 text-xs sm:text-sm font-semibold text-slate-900 dark:text-white">
                  <FolderOpen className="w-4 h-4 shrink-0 text-slate-600 dark:text-slate-300" />
                  <span>3. Parcourir les fichiers du téléphone</span>
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                  Sur Android, les vocaux WhatsApp (.opus) se trouvent dans :{" "}
                  <span className="font-mono text-slate-700 dark:text-slate-300">
                    Android / media / com.whatsapp / WhatsApp / Media / WhatsApp Voice Notes
                  </span>
                </p>
                <div className="flex flex-col sm:flex-row gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      (importModalSender === "B"
                        ? fileInputBRef
                        : fileInputARef
                      ).current?.click()
                    }
                    className="flex-1 min-h-[42px] px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-700 text-xs font-semibold flex items-center justify-center gap-2"
                  >
                    <Upload className="w-4 h-4 shrink-0" />
                    <span>Fichiers audio</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      (importModalSender === "B"
                        ? anyFileInputBRef
                        : anyFileInputARef
                      ).current?.click()
                    }
                    className="flex-1 min-h-[42px] px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-medium flex items-center justify-center gap-2"
                  >
                    <FolderOpen className="w-4 h-4 shrink-0" />
                    <span>Tous les fichiers (.opus)</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
