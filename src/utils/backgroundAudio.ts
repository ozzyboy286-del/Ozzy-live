import { useCallback, useEffect, useRef, useState } from "react";

export interface BackgroundTrack {
  id: string;
  title: string;
  subtitle: string;
  audioUrl: string;
}

export type PlaybackStatus =
  | "idle"
  | "countdown"
  | "playing"
  | "keepalive"
  | "paused";

function writeString(view: DataView, offset: number, str: string) {
  for (let i = 0; i < str.length; i++) {
    view.setUint8(offset + i, str.charCodeAt(i));
  }
}

export function createSilentWavBlobUrl(durationSec = 1): string {
  const sampleRate = 8000;
  const numSamples = Math.floor(sampleRate * durationSec);
  const dataSize = numSamples * 2;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);

  writeString(view, 0, "RIFF");
  view.setUint32(4, 36 + dataSize, true);
  writeString(view, 8, "WAVE");
  writeString(view, 12, "fmt ");
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, 1, true); // Mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeString(view, 36, "data");
  view.setUint32(40, dataSize, true);

  const blob = new Blob([buffer], { type: "audio/wav" });
  return URL.createObjectURL(blob);
}

export function base64ToAudioBlobUrl(base64: string, mimeType = "audio/wav"): string {
  const cleanBase64 = base64
    .replace(/-/g, "+")
    .replace(/_/g, "/")
    .replace(/\s+/g, "");
  const binary = atob(cleanBase64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const blob = new Blob([bytes], { type: mimeType });
  return URL.createObjectURL(blob);
}

export function useBackgroundAudio() {
  const audioElRef = useRef<HTMLAudioElement | null>(null);
  const webAudioCtxRef = useRef<AudioContext | null>(null);
  const scheduledSourcesRef = useRef<AudioBufferSourceNode[]>([]);
  const silentUrlRef = useRef<string | null>(null);
  const countdownTimerRef = useRef<number | null>(null);
  const playEndTimerRef = useRef<number | null>(null);
  const playGenerationRef = useRef<number>(0);

  const [status, setStatus] = useState<PlaybackStatus>("idle");
  const [countdownLeft, setCountdownLeft] = useState<number>(0);
  const [activeTrack, setActiveTrack] = useState<BackgroundTrack | null>(null);
  const [delaySeconds, setDelaySeconds] = useState<number>(5);
  const [repeatCount, setRepeatCount] = useState<number>(1);
  const [playbackRate, setPlaybackRate] = useState<number>(1);
  // Stealth Web Audio mode avoids MediaSession / OS player registration so WhatsApp & Facebook can open their mic
  const [stealthMode, setStealthMode] = useState<boolean>(true);
  // Keep-alive silent <audio> defaults to false because active MediaSession blocks WhatsApp mic recording
  const [keepAliveEnabled, setKeepAliveEnabled] = useState<boolean>(false);
  const [audioError, setAudioError] = useState<string | null>(null);

  const activeTrackRef = useRef<BackgroundTrack | null>(null);
  const remainingRepeatsRef = useRef<number>(1);
  const stealthModeRef = useRef<boolean>(stealthMode);
  const keepAliveRef = useRef<boolean>(keepAliveEnabled);
  const playbackRateRef = useRef<number>(playbackRate);
  const isPlayingSilentRef = useRef<boolean>(false);

  useEffect(() => {
    stealthModeRef.current = stealthMode;
  }, [stealthMode]);

  useEffect(() => {
    keepAliveRef.current = keepAliveEnabled;
  }, [keepAliveEnabled]);

  useEffect(() => {
    playbackRateRef.current = playbackRate;
    if (audioElRef.current && !isPlayingSilentRef.current) {
      audioElRef.current.playbackRate = playbackRate;
    }
  }, [playbackRate]);

  const clearTimers = useCallback(() => {
    if (countdownTimerRef.current !== null) {
      window.clearInterval(countdownTimerRef.current);
      countdownTimerRef.current = null;
    }
    if (playEndTimerRef.current !== null) {
      window.clearTimeout(playEndTimerRef.current);
      playEndTimerRef.current = null;
    }
    setCountdownLeft(0);
  }, []);

  const stopScheduledWebAudio = useCallback(() => {
    for (const src of scheduledSourcesRef.current) {
      try {
        src.stop();
        src.disconnect();
      } catch {
        // Ignore already-stopped nodes
      }
    }
    scheduledSourcesRef.current = [];
  }, []);

  const ensureWebAudioContext = useCallback((): AudioContext | null => {
    if (typeof window === "undefined") return null;
    const Ctor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!Ctor) return null;

    if (!webAudioCtxRef.current || webAudioCtxRef.current.state === "closed") {
      webAudioCtxRef.current = new Ctor();
    }
    if (webAudioCtxRef.current.state === "suspended") {
      void webAudioCtxRef.current.resume().catch(() => {});
    }
    return webAudioCtxRef.current;
  }, []);

  const ensureSilentUrl = useCallback(() => {
    if (!silentUrlRef.current) {
      silentUrlRef.current = createSilentWavBlobUrl(1);
    }
    return silentUrlRef.current;
  }, []);

  const updateMediaSession = useCallback(
    (track: BackgroundTrack | null, state: "playing" | "paused" | "none") => {
      if (stealthModeRef.current && state !== "none") {
        // Never advertise MediaSession in stealth mode so WhatsApp/Facebook don't detect a competing player
        return;
      }
      if (typeof navigator === "undefined" || !("mediaSession" in navigator)) return;
      try {
        if (state === "none") {
          navigator.mediaSession.metadata = null;
        } else if (track) {
          navigator.mediaSession.metadata = new MediaMetadata({
            title: track.title,
            artist: "OzzyLive · jboy Ozzy",
            album: track.subtitle,
          });
        }
        navigator.mediaSession.playbackState = state;
      } catch {
        // Ignore unsupported MediaMetadata environments
      }
    },
    []
  );

  const startSilentKeepAlive = useCallback(async () => {
    const audio = audioElRef.current;
    if (!audio) return;
    isPlayingSilentRef.current = true;
    audio.src = ensureSilentUrl();
    audio.loop = true;
    audio.playbackRate = 1;
    audio.volume = 0.01;
    try {
      await audio.play();
      setStatus("keepalive");
      if (!stealthModeRef.current) {
        updateMediaSession(activeTrackRef.current, "playing");
      }
    } catch {
      // Browser blocked silent play outside gesture
    }
  }, [ensureSilentUrl, updateMediaSession]);

  const playWithHtmlAudio = useCallback(
    async (track: BackgroundTrack, repeats: number) => {
      const audio = audioElRef.current;
      if (!audio) return;

      activeTrackRef.current = track;
      setActiveTrack(track);
      remainingRepeatsRef.current = Math.max(1, repeats);
      isPlayingSilentRef.current = false;

      audio.loop = false;
      audio.volume = 1;
      audio.src = track.audioUrl;
      audio.playbackRate = playbackRateRef.current;

      try {
        await audio.play();
        setStatus("playing");
        setAudioError(null);
        if (!stealthModeRef.current) {
          updateMediaSession(track, "playing");
        }
      } catch {
        setStatus("paused");
        setAudioError(
          "Lecture bloquée par le navigateur. Utilisez « Envoyer (WhatsApp / FB) » ou relancez manuellement."
        );
        if (!stealthModeRef.current) {
          updateMediaSession(track, "paused");
        }
      }
    },
    [updateMediaSession]
  );

  const scheduleStealthWebAudio = useCallback(
    async (
      track: BackgroundTrack,
      delaySec: number,
      repeats: number,
      generation: number
    ): Promise<boolean> => {
      const ctx = ensureWebAudioContext();
      if (!ctx) return false;

      try {
        const resp = await fetch(track.audioUrl);
        const arrayBuf = await resp.arrayBuffer();
        const audioBuffer = await ctx.decodeAudioData(arrayBuf.slice(0));

        if (playGenerationRef.current !== generation) {
          return true;
        }

        if (ctx.state === "suspended") {
          await ctx.resume();
        }

        const rate = playbackRateRef.current;
        const singleDuration = audioBuffer.duration / rate;
        const gapSec = 0.35;
        const startAt = ctx.currentTime + Math.max(0.05, delaySec);

        const createdSources: AudioBufferSourceNode[] = [];
        for (let i = 0; i < Math.max(1, repeats); i++) {
          const src = ctx.createBufferSource();
          src.buffer = audioBuffer;
          src.playbackRate.value = rate;
          src.connect(ctx.destination);
          const offsetAt = startAt + i * (singleDuration + gapSec);
          src.start(offsetAt);
          createdSources.push(src);
        }

        scheduledSourcesRef.current = createdSources;

        const totalPlaybackMs = Math.ceil(
          (Math.max(1, repeats) * singleDuration +
            Math.max(0, repeats - 1) * gapSec) *
            1000
        );

        if (delaySec <= 0) {
          setStatus("playing");
        }

        playEndTimerRef.current = window.setTimeout(() => {
          if (playGenerationRef.current !== generation) return;
          scheduledSourcesRef.current = [];
          setStatus("idle");
        }, Math.max(0, delaySec * 1000) + totalPlaybackMs + 200);

        return true;
      } catch {
        return false;
      }
    },
    [ensureWebAudioContext]
  );

  const stopAll = useCallback(() => {
    playGenerationRef.current += 1;
    clearTimers();
    stopScheduledWebAudio();
    const audio = audioElRef.current;
    if (audio) {
      audio.pause();
      audio.loop = false;
      audio.removeAttribute("src");
      audio.load();
    }
    isPlayingSilentRef.current = false;
    setStatus("idle");
    updateMediaSession(activeTrackRef.current, "none");
  }, [clearTimers, stopScheduledWebAudio, updateMediaSession]);

  // Triggered synchronously inside user tap so mobile OS unlocks audio channel immediately
  const playForFacebook = useCallback(
    (track: BackgroundTrack, customDelaySec?: number) => {
      setAudioError(null);
      playGenerationRef.current += 1;
      const generation = playGenerationRef.current;
      clearTimers();
      stopScheduledWebAudio();

      const audio = audioElRef.current;
      if (audio) {
        audio.pause();
        audio.loop = false;
      }

      activeTrackRef.current = track;
      setActiveTrack(track);

      const delay = customDelaySec !== undefined ? customDelaySec : delaySeconds;

      if (stealthModeRef.current) {
        // Clear any leftover MediaSession state so WhatsApp & Facebook cannot detect an active player
        updateMediaSession(null, "none");
        ensureWebAudioContext();

        if (delay <= 0) {
          setStatus("playing");
          void scheduleStealthWebAudio(track, 0, repeatCount, generation).then(
            (ok) => {
              if (!ok && playGenerationRef.current === generation) {
                void playWithHtmlAudio(track, repeatCount);
              }
            }
          );
          return;
        }

        setStatus("countdown");
        setCountdownLeft(delay);

        // Pre-schedule Web Audio buffer on the hardware audio clock without touching MediaSession
        const webAudioPromise = scheduleStealthWebAudio(
          track,
          delay,
          repeatCount,
          generation
        );

        let remaining = delay;
        countdownTimerRef.current = window.setInterval(() => {
          if (playGenerationRef.current !== generation) {
            clearTimers();
            return;
          }
          remaining -= 1;
          if (remaining <= 0) {
            if (countdownTimerRef.current !== null) {
              window.clearInterval(countdownTimerRef.current);
              countdownTimerRef.current = null;
            }
            setCountdownLeft(0);
            void webAudioPromise.then((ok) => {
              if (playGenerationRef.current !== generation) return;
              if (ok) {
                setStatus("playing");
              } else {
                void playWithHtmlAudio(track, repeatCount);
              }
            });
          } else {
            setCountdownLeft(remaining);
          }
        }, 1000);
        return;
      }

      // Standard <audio> + MediaSession mode (for notification-tray controls)
      if (delay <= 0) {
        void playWithHtmlAudio(track, repeatCount);
        return;
      }

      if (audio) {
        isPlayingSilentRef.current = true;
        audio.src = ensureSilentUrl();
        audio.loop = true;
        audio.volume = 0.01;
        void audio.play().catch(() => {});
      }

      setStatus("countdown");
      setCountdownLeft(delay);
      updateMediaSession(track, "playing");

      let remaining = delay;
      countdownTimerRef.current = window.setInterval(() => {
        remaining -= 1;
        if (remaining <= 0) {
          clearTimers();
          void playWithHtmlAudio(track, repeatCount);
        } else {
          setCountdownLeft(remaining);
        }
      }, 1000);
    },
    [
      clearTimers,
      delaySeconds,
      ensureSilentUrl,
      ensureWebAudioContext,
      playWithHtmlAudio,
      repeatCount,
      scheduleStealthWebAudio,
      stopScheduledWebAudio,
      updateMediaSession,
    ]
  );

  const replayActive = useCallback(() => {
    if (!activeTrackRef.current) return;
    playForFacebook(activeTrackRef.current, 0);
  }, [playForFacebook]);

  const toggleKeepAliveSession = useCallback(() => {
    if (status === "keepalive") {
      stopAll();
    } else {
      setStealthMode(false);
      stealthModeRef.current = false;
      void startSilentKeepAlive();
    }
  }, [startSilentKeepAlive, status, stopAll]);

  // Attach single persistent DOM <audio> element & MediaSession action handlers (only active outside stealth mode)
  useEffect(() => {
    const audio = document.createElement("audio");
    audio.setAttribute("playsinline", "true");
    audio.preload = "auto";
    audio.style.display = "none";
    document.body.appendChild(audio);
    audioElRef.current = audio;

    const handleEnded = () => {
      if (isPlayingSilentRef.current) return;

      if (remainingRepeatsRef.current > 1) {
        remainingRepeatsRef.current -= 1;
        audio.currentTime = 0;
        void audio.play().catch(() => {});
        return;
      }

      if (keepAliveRef.current && !stealthModeRef.current) {
        void startSilentKeepAlive();
      } else {
        setStatus("idle");
        updateMediaSession(activeTrackRef.current, "none");
      }
    };

    audio.addEventListener("ended", handleEnded);

    if ("mediaSession" in navigator) {
      try {
        navigator.mediaSession.setActionHandler("play", () => {
          if (activeTrackRef.current) {
            void playWithHtmlAudio(activeTrackRef.current, 1);
          }
        });
        navigator.mediaSession.setActionHandler("pause", () => {
          stopAll();
        });
        navigator.mediaSession.setActionHandler("stop", () => {
          stopAll();
        });
        navigator.mediaSession.setActionHandler("previoustrack", () => {
          if (activeTrackRef.current) {
            void playWithHtmlAudio(activeTrackRef.current, 1);
          }
        });
      } catch {
        // Ignore if action handler not supported
      }
    }

    return () => {
      clearTimers();
      stopScheduledWebAudio();
      audio.removeEventListener("ended", handleEnded);
      audio.pause();
      audio.remove();
      if (webAudioCtxRef.current && webAudioCtxRef.current.state !== "closed") {
        void webAudioCtxRef.current.close().catch(() => {});
      }
      if (silentUrlRef.current) {
        URL.revokeObjectURL(silentUrlRef.current);
      }
    };
  }, [
    clearTimers,
    playWithHtmlAudio,
    startSilentKeepAlive,
    stopAll,
    stopScheduledWebAudio,
    updateMediaSession,
  ]);

  return {
    status,
    countdownLeft,
    activeTrack,
    delaySeconds,
    setDelaySeconds,
    repeatCount,
    setRepeatCount,
    playbackRate,
    setPlaybackRate,
    stealthMode,
    setStealthMode,
    keepAliveEnabled,
    setKeepAliveEnabled,
    audioError,
    playForFacebook,
    replayActive,
    stopAll,
    toggleKeepAliveSession,
  };
}
