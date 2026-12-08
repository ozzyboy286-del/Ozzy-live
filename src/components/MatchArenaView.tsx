import React, { useEffect, useRef, useState } from "react";
import { Volume2, VolumeX, Pause, Play, LogOut, RotateCcw } from "lucide-react";
import {
  createMatchState,
  createPitchPlayer,
  DEFAULT_APPEARANCE,
  EMPTY_INPUT,
  getPenaltyWinner,
  stepGameState,
  switchControlledPlayer,
} from "../game/engine.ts";
import { PitchCanvas } from "../game/PitchCanvas.tsx";
import { soundEngine } from "../game/sound.ts";
import type {
  BotDifficulty,
  ChatEntry,
  GameState,
  MatchAppearance,
  MatchMode,
  PlayerInput,
  TieBreakerMode,
} from "../game/types.ts";

interface MatchArenaViewProps {
  kind: "online" | "ai" | "local2p";
  onlineState?: GameState | null;
  localClientId?: string;
  isHost?: boolean;
  pingMs?: number | null;
  recentChat?: ChatEntry[];
  onSendInput?: (input: PlayerInput) => void;
  onSendReaction?: (text: string) => void;
  onOnlineRematch?: () => void;
  onLeaveMatch: () => void;
  playerName?: string;
  playerNumber?: number;
  localMode?: MatchMode;
  withGoalies?: boolean;
  powerUpsEnabled?: boolean;
  tieBreaker?: TieBreakerMode;
  appearance?: MatchAppearance;
  durationSec?: number;
  botDifficulty?: BotDifficulty;
}

const QUICK_REACTIONS = [
  "Bien joué !",
  "Quel arrêt !",
  "Tir puissant !",
  "Dommage !",
];

function formatClock(sec: number): string {
  const s = Math.max(0, Math.ceil(sec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(m).padStart(2, "0")}:${String(rem).padStart(2, "0")}`;
}

export const MatchArenaView: React.FC<MatchArenaViewProps> = ({
  kind,
  onlineState,
  localClientId,
  isHost = false,
  pingMs = null,
  recentChat = [],
  onSendInput,
  onSendReaction,
  onOnlineRematch,
  onLeaveMatch,
  playerName = "jboy Ozzy",
  playerNumber = 10,
  localMode = "1v1",
  withGoalies = true,
  powerUpsEnabled = true,
  tieBreaker = "penalties",
  appearance = DEFAULT_APPEARANCE,
  durationSec = 120,
  botDifficulty = "pro",
}) => {
  const [muted, setMuted] = useState(soundEngine.isMuted());
  const [paused, setPaused] = useState(false);
  const [showTouchPad, setShowTouchPad] = useState(false);

  const buildLocalMatch = (): GameState => {
    const teamSize = localMode === "3v3" ? 3 : localMode === "2v2" ? 2 : 1;
    const players = [
      createPitchPlayer({
        id: "p1",
        name: playerName || "Joueur 1",
        number: playerNumber,
        team: "blue",
        isBot: false,
        ownerClientId: "p1",
      }),
    ];

    if (kind === "local2p") {
      players.push(
        createPitchPlayer({
          id: "p2",
          name: "Joueur 2",
          number: 9,
          team: "red",
          isBot: false,
          ownerClientId: "p2",
        })
      );
    } else {
      for (let i = 1; i < teamSize; i++) {
        players.push(
          createPitchPlayer({
            id: `ally-${i}`,
            name: `Coéquipier ${i + 1}`,
            number: 6 + i * 2,
            team: "blue",
            isBot: true,
            ownerClientId: "p1",
          })
        );
      }

      for (let i = 0; i < teamSize; i++) {
        players.push(
          createPitchPlayer({
            id: `ai-${i + 1}`,
            name:
              i === 0
                ? botDifficulty === "legende"
                  ? "IA Légende"
                  : botDifficulty === "pro"
                  ? "IA Pro"
                  : "IA Amateur"
                : `IA ${i + 1}`,
            number: 5 + i * 2,
            team: "red",
            isBot: true,
          })
        );
      }
    }

    return createMatchState({
      mode: kind === "local2p" ? "1v1" : localMode,
      withGoalies,
      powerUpsEnabled,
      tieBreaker,
      appearance,
      durationSec,
      players,
    });
  };

  const [localState, setLocalState] = useState<GameState>(() =>
    kind === "online" ? (onlineState as GameState) : buildLocalMatch()
  );
  const localStateRef = useRef<GameState>(localState);
  const pausedRef = useRef(paused);
  pausedRef.current = paused;

  const keysRef = useRef<Set<string>>(new Set());
  const prevLocalSwitchRef = useRef<boolean>(false);
  const touchInputRef = useRef<Partial<PlayerInput>>({});
  const joystickCenterRef = useRef<{ x: number; y: number } | null>(null);
  const [joystickThumb, setJoystickThumb] = useState<{ x: number; y: number }>({
    x: 0,
    y: 0,
  });

  useEffect(() => {
    if (
      typeof window !== "undefined" &&
      ("ontouchstart" in window || navigator.maxTouchPoints > 0)
    ) {
      setShowTouchPad(true);
    }
  }, []);

  const lastOnlineTickRef = useRef<number>(-1);
  useEffect(() => {
    if (kind !== "online" || !onlineState) return;
    if (onlineState.tick !== lastOnlineTickRef.current) {
      lastOnlineTickRef.current = onlineState.tick;
      if (onlineState.events.length > 0) {
        soundEngine.playEvents(onlineState.events);
      }
    }
  }, [kind, onlineState]);

  const readP1Input = (): PlayerInput => {
    const keys = keysRef.current;
    const t = touchInputRef.current;

    const up =
      keys.has("KeyW") ||
      (kind !== "local2p" && keys.has("ArrowUp")) ||
      Boolean(t.up);
    const down =
      keys.has("KeyS") ||
      (kind !== "local2p" && keys.has("ArrowDown")) ||
      Boolean(t.down);
    const left =
      keys.has("KeyA") ||
      (kind !== "local2p" && keys.has("ArrowLeft")) ||
      Boolean(t.left);
    const right =
      keys.has("KeyD") ||
      (kind !== "local2p" && keys.has("ArrowRight")) ||
      Boolean(t.right);
    const sprint =
      keys.has("ShiftLeft") ||
      keys.has("KeyF") ||
      (kind !== "local2p" && keys.has("ShiftRight")) ||
      Boolean(t.sprint);
    const kickHeld = keys.has("Space") || Boolean(t.kickHeld);
    const passPressed = keys.has("KeyQ") || keys.has("KeyX") || Boolean(t.passPressed);
    const slidePressed = keys.has("KeyE") || keys.has("KeyC") || Boolean(t.slidePressed);
    const switchPressed = keys.has("Tab") || keys.has("KeyR") || Boolean(t.switchPressed);

    return {
      up,
      down,
      left,
      right,
      sprint,
      kickHeld,
      passPressed,
      slidePressed,
      switchPressed,
      ...(typeof t.ax === "number" && typeof t.ay === "number"
        ? { ax: t.ax, ay: t.ay }
        : {}),
    };
  };

  const readP2Input = (): PlayerInput => {
    const keys = keysRef.current;
    return {
      up: keys.has("ArrowUp"),
      down: keys.has("ArrowDown"),
      left: keys.has("ArrowLeft"),
      right: keys.has("ArrowRight"),
      sprint: keys.has("ShiftRight") || keys.has("KeyM"),
      kickHeld: keys.has("Enter") || keys.has("Numpad0") || keys.has("KeyK"),
      slidePressed: keys.has("KeyL") || keys.has("Slash"),
    };
  };

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA")) {
        return;
      }
      if (
        [
          "Space",
          "Tab",
          "ArrowUp",
          "ArrowDown",
          "ArrowLeft",
          "ArrowRight",
        ].includes(e.code)
      ) {
        e.preventDefault();
      }
      soundEngine.unlock();
      keysRef.current.add(e.code);
      if (kind === "online" && onSendInput) {
        onSendInput(readP1Input());
      }
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      keysRef.current.delete(e.code);
      if (kind === "online" && onSendInput) {
        onSendInput(readP1Input());
      }
    };

    const handleBlur = () => {
      keysRef.current.clear();
      touchInputRef.current = {};
      if (kind === "online" && onSendInput) {
        onSendInput({ ...EMPTY_INPUT });
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("keyup", handleKeyUp);
    window.addEventListener("blur", handleBlur);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("keyup", handleKeyUp);
      window.removeEventListener("blur", handleBlur);
    };
  }, [kind, onSendInput]);

  useEffect(() => {
    if (kind !== "online" || !onSendInput) return;
    const id = window.setInterval(() => {
      onSendInput(readP1Input());
    }, 33);
    return () => window.clearInterval(id);
  }, [kind, onSendInput]);

  useEffect(() => {
    if (kind === "online") return;
    let rafId = 0;
    let lastTime = performance.now();
    let accumulator = 0;
    const stepMs = 1000 / 60;

    const loop = (now: number) => {
      const delta = Math.min(80, now - lastTime);
      lastTime = now;

      if (!pausedRef.current) {
        accumulator += delta;
        let stepped = false;
        while (accumulator >= stepMs) {
          const p1Input = readP1Input();
          if (
            p1Input.switchPressed &&
            !prevLocalSwitchRef.current &&
            localStateRef.current.phase === "PLAYING"
          ) {
            switchControlledPlayer(localStateRef.current, "p1");
          }
          prevLocalSwitchRef.current = Boolean(p1Input.switchPressed);

          const inputs: Record<string, PlayerInput> = {
            p1: p1Input,
          };
          if (kind === "local2p") {
            inputs.p2 = readP2Input();
          }
          stepGameState(localStateRef.current, inputs, botDifficulty, 1 / 60);
          if (localStateRef.current.events.length > 0) {
            soundEngine.playEvents(localStateRef.current.events);
          }
          accumulator -= stepMs;
          stepped = true;
        }
        if (stepped) {
          setLocalState({
            ...localStateRef.current,
            players: localStateRef.current.players.map((p) => ({ ...p })),
            ball: { ...localStateRef.current.ball },
            powerUps: localStateRef.current.powerUps.map((pu) => ({ ...pu })),
            penalty: localStateRef.current.penalty
              ? {
                  ...localStateRef.current.penalty,
                  blueResults: [...localStateRef.current.penalty.blueResults],
                  redResults: [...localStateRef.current.penalty.redResults],
                }
              : null,
          });
        }
      }

      rafId = requestAnimationFrame(loop);
    };

    rafId = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(rafId);
  }, [kind, botDifficulty]);

  const activeState = kind === "online" && onlineState ? onlineState : localState;
  const localPlayerIds =
    kind === "online"
      ? localClientId
        ? [localClientId]
        : []
      : kind === "local2p"
      ? ["p1", "p2"]
      : ["p1"];

  const controlledPlayer = activeState.players.find(
    (p) =>
      !p.isBot &&
      !p.isGoalie &&
      (localPlayerIds.includes(p.id) ||
        (p.ownerClientId ? localPlayerIds.includes(p.ownerClientId) : false))
  );

  const toggleMute = () => {
    const next = !muted;
    soundEngine.setMuted(next);
    setMuted(next);
  };

  const handleRestartLocal = () => {
    const fresh = buildLocalMatch();
    localStateRef.current = fresh;
    setLocalState(fresh);
    setPaused(false);
    soundEngine.unlock();
  };

  const latestReaction = recentChat
    .filter((c) => c.isReaction && Date.now() - c.timestamp < 3600)
    .slice(-1)[0];

  const handleJoystickStart = (e: React.PointerEvent<HTMLDivElement>) => {
    soundEngine.unlock();
    e.currentTarget.setPointerCapture(e.pointerId);
    const rect = e.currentTarget.getBoundingClientRect();
    joystickCenterRef.current = {
      x: rect.left + rect.width / 2,
      y: rect.top + rect.height / 2,
    };
    updateJoystickMove(e.clientX, e.clientY);
  };

  const updateJoystickMove = (cx: number, cy: number) => {
    const center = joystickCenterRef.current;
    if (!center) return;
    const maxR = 42;
    const dx = cx - center.x;
    const dy = cy - center.y;
    const dist = Math.hypot(dx, dy);
    const clampedDist = Math.min(maxR, dist);
    const angle = Math.atan2(dy, dx);
    const tx = Math.cos(angle) * clampedDist;
    const ty = Math.sin(angle) * clampedDist;
    setJoystickThumb({ x: tx, y: ty });
    touchInputRef.current.ax = tx / maxR;
    touchInputRef.current.ay = ty / maxR;
    if (kind === "online" && onSendInput) onSendInput(readP1Input());
  };

  const handleJoystickEnd = () => {
    joystickCenterRef.current = null;
    setJoystickThumb({ x: 0, y: 0 });
    delete touchInputRef.current.ax;
    delete touchInputRef.current.ay;
    if (kind === "online" && onSendInput) onSendInput(readP1Input());
  };

  const penaltyWinner = getPenaltyWinner(activeState.penalty);
  const winnerTeam =
    activeState.scoreBlue > activeState.scoreRed
      ? "blue"
      : activeState.scoreRed > activeState.scoreBlue
      ? "red"
      : penaltyWinner;

  const bluePenGoals = activeState.penalty
    ? activeState.penalty.blueResults.filter((r) => r === "goal").length
    : 0;
  const redPenGoals = activeState.penalty
    ? activeState.penalty.redResults.filter((r) => r === "goal").length
    : 0;

  return (
    <div className="min-h-screen bg-[#0B1118] text-slate-100 flex flex-col">
      {/* Broadcast Scorebug Top Bar */}
      <header className="border-b border-white/10 bg-[#0F1722]">
        <div className="max-w-6xl mx-auto px-4 py-2.5 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <span className="font-display text-xl font-extrabold tracking-tight text-white whitespace-nowrap">
              Stade Duel
            </span>
            {kind === "online" && pingMs !== null && (
              <span className="text-xs font-mono tabular-nums text-emerald-400 whitespace-nowrap hidden sm:inline">
                {pingMs} ms
              </span>
            )}
            {controlledPlayer?.buffKind && (
              <span className="text-xs font-semibold text-amber-400 whitespace-nowrap hidden md:inline">
                · {controlledPlayer.buffKind === "fire_shot" ? "Tir Canon" : "Turbo Éclair"}
              </span>
            )}
          </div>

          {/* Center Scorebug */}
          <div className="flex items-center gap-3 sm:gap-5">
            <div className="flex items-center gap-2.5">
              <span className="text-xs sm:text-sm font-semibold text-blue-400 whitespace-nowrap">
                Bleu
              </span>
              <span className="font-display text-2xl sm:text-3xl font-extrabold tabular-nums text-white bg-blue-600/20 border border-blue-500/40 px-3 py-0.5 rounded-md">
                {activeState.scoreBlue}
              </span>
            </div>

            <div className="flex flex-col items-center">
              <span
                className={`font-mono text-sm sm:text-lg font-bold tabular-nums whitespace-nowrap ${
                  activeState.phase === "PENALTIES" || activeState.isOvertime
                    ? "text-amber-400"
                    : "text-white"
                }`}
              >
                {activeState.phase === "PENALTIES"
                  ? "TIRS AU BUT"
                  : activeState.isOvertime
                  ? "BUT EN OR"
                  : formatClock(activeState.timeRemaining)}
              </span>
            </div>

            <div className="flex items-center gap-2.5">
              <span className="font-display text-2xl sm:text-3xl font-extrabold tabular-nums text-white bg-rose-600/20 border border-rose-500/40 px-3 py-0.5 rounded-md">
                {activeState.scoreRed}
              </span>
              <span className="text-xs sm:text-sm font-semibold text-rose-400 whitespace-nowrap">
                Rouge
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={toggleMute}
              aria-label={muted ? "Activer le son" : "Couper le son"}
              className="p-2 rounded-lg bg-slate-800/80 hover:bg-slate-700 text-slate-200 transition-colors cursor-pointer"
            >
              {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            </button>
            {kind !== "online" && (
              <button
                type="button"
                onClick={() => setPaused((p) => !p)}
                aria-label={paused ? "Reprendre" : "Pause"}
                className="p-2 rounded-lg bg-slate-800/80 hover:bg-slate-700 text-slate-200 transition-colors cursor-pointer"
              >
                {paused ? <Play className="w-4 h-4" /> : <Pause className="w-4 h-4" />}
              </button>
            )}
            <button
              type="button"
              onClick={onLeaveMatch}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg bg-slate-800/80 hover:bg-rose-600/20 hover:text-rose-300 text-slate-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Quitter</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Pitch Stage */}
      <main className="flex-1 flex flex-col items-center justify-center px-3 sm:px-6 py-4 relative">
        <div className="w-full max-w-5xl relative">
          <PitchCanvas
            gameState={activeState}
            localPlayerIds={localPlayerIds}
            hideSecretPenaltyAim={kind === "local2p"}
          />

          {latestReaction && (
            <div className="absolute top-3 left-1/2 -translate-x-1/2 pointer-events-none bg-[#0B1118]/90 border border-white/15 px-3.5 py-1.5 rounded-lg text-xs font-medium text-slate-100 shadow-lg">
              <span
                className={
                  latestReaction.senderTeam === "blue"
                    ? "text-blue-400 font-semibold"
                    : "text-rose-400 font-semibold"
                }
              >
                {latestReaction.senderName}
              </span>
              <span className="mx-1.5 text-slate-500">·</span>
              <span>{latestReaction.text}</span>
            </div>
          )}

          {paused && kind !== "online" && activeState.phase !== "FINISHED" && (
            <div className="absolute inset-0 bg-[#0B1118]/80 backdrop-blur-sm rounded-xl flex flex-col items-center justify-center gap-4 p-6">
              <h2 className="font-display text-4xl font-extrabold text-white">
                Match en pause
              </h2>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => setPaused(false)}
                  className="px-5 py-2.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Reprendre
                </button>
                <button
                  type="button"
                  onClick={handleRestartLocal}
                  className="px-5 py-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-white font-semibold text-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Recommencer
                </button>
              </div>
            </div>
          )}

          {activeState.phase === "FINISHED" && (
            <div className="absolute inset-0 bg-[#0B1118]/88 backdrop-blur-sm rounded-xl flex items-center justify-center p-4">
              <div className="w-full max-w-md bg-[#131C26] border border-white/10 rounded-xl p-6 shadow-2xl">
                <p className="text-xs font-semibold text-emerald-400 text-center">
                  Fin du match
                </p>
                <h2 className="font-display text-4xl font-extrabold text-white text-center mt-1">
                  {winnerTeam === "blue"
                    ? "Victoire Équipe Bleue"
                    : winnerTeam === "red"
                    ? "Victoire Équipe Rouge"
                    : "Match nul"}
                </h2>

                <div className="flex items-center justify-center gap-6 my-4 py-3 border-y border-white/10">
                  <div className="text-center">
                    <div className="text-xs text-blue-400 font-semibold">Bleu</div>
                    <div className="font-display text-4xl font-extrabold tabular-nums text-white">
                      {activeState.scoreBlue}
                    </div>
                  </div>
                  <div className="text-slate-500 font-display text-2xl">-</div>
                  <div className="text-center">
                    <div className="text-xs text-rose-400 font-semibold">Rouge</div>
                    <div className="font-display text-4xl font-extrabold tabular-nums text-white">
                      {activeState.scoreRed}
                    </div>
                  </div>
                </div>

                {activeState.penalty && (
                  <p className="text-center text-xs font-mono tabular-nums text-amber-400 -mt-2 mb-3">
                    Tirs au but : {bluePenGoals} - {redPenGoals}
                  </p>
                )}

                <div className="space-y-1.5 mb-5 max-h-36 overflow-y-auto">
                  {activeState.players
                    .filter((p) => !p.isGoalie)
                    .map((p) => (
                      <div
                        key={p.id}
                        className="flex items-center justify-between text-xs px-2.5 py-1.5 rounded bg-slate-900/60"
                      >
                        <span
                          className={
                            p.team === "blue" ? "text-blue-300 font-medium" : "text-rose-300 font-medium"
                          }
                        >
                          #{p.number} {p.name}
                        </span>
                        <span className="font-mono tabular-nums text-slate-300">
                          {p.goals} {p.goals > 1 ? "buts" : "but"}
                        </span>
                      </div>
                    ))}
                </div>

                <div className="flex items-center justify-center gap-3">
                  {kind !== "online" ? (
                    <button
                      type="button"
                      onClick={handleRestartLocal}
                      className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <RotateCcw className="w-4 h-4" />
                      <span>Rejouer</span>
                    </button>
                  ) : isHost && onOnlineRematch ? (
                    <button
                      type="button"
                      onClick={onOnlineRematch}
                      className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <RotateCcw className="w-4 h-4" />
                      <span>Retour au salon</span>
                    </button>
                  ) : (
                    <span className="text-xs text-slate-400">
                      En attente de l'hôte pour relancer
                    </span>
                  )}

                  <button
                    type="button"
                    onClick={onLeaveMatch}
                    className="px-4 py-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold text-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Quitter
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Bottom Controls Hint & Online Quick Reactions */}
        <div className="w-full max-w-5xl mt-3 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-400">
          <div>
            {activeState.phase === "PENALTIES" ? (
              <span>
                Tirs au but : Haut / Bas pour viser ou plonger · Espace (ou Entrée J2) pour valider
              </span>
            ) : kind === "local2p" ? (
              <span>
                Bleu : ZQSD + Espace (Tir) + E (Tacle) · Rouge : Flèches + Entrée (Tir) + L (Tacle)
              </span>
            ) : (
              <span>
                ZQSD / Flèches · Tir : Espace · Passe : X · Tacle : E · Sprint : Maj · Changer : Tab
              </span>
            )}
          </div>

          {kind === "online" && onSendReaction && (
            <div className="flex items-center gap-1.5 flex-wrap">
              {QUICK_REACTIONS.map((label) => (
                <button
                  key={label}
                  type="button"
                  onClick={() => onSendReaction(label)}
                  className="px-2.5 py-1 rounded-md bg-slate-800/90 hover:bg-slate-700 text-slate-200 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {label}
                </button>
              ))}
            </div>
          )}

          {kind !== "local2p" && (
            <button
              type="button"
              onClick={() => setShowTouchPad((v) => !v)}
              className="text-xs text-slate-400 hover:text-slate-200 underline cursor-pointer sm:hidden"
            >
              {showTouchPad ? "Masquer pad tactile" : "Afficher pad tactile"}
            </button>
          )}
        </div>

        {/* Mobile / Touch Virtual Gamepad */}
        {showTouchPad && kind !== "local2p" && (
          <div className="w-full max-w-5xl mt-4 flex items-center justify-between px-2 pb-safe select-none">
            <div
              onPointerDown={handleJoystickStart}
              onPointerMove={(e) => {
                if (joystickCenterRef.current) {
                  updateJoystickMove(e.clientX, e.clientY);
                }
              }}
              onPointerUp={handleJoystickEnd}
              onPointerCancel={handleJoystickEnd}
              className="w-28 h-28 rounded-full bg-slate-800/70 border border-white/15 relative flex items-center justify-center touch-none"
            >
              <div
                className="w-12 h-12 rounded-full bg-emerald-500/85 border border-white/40 shadow-lg pointer-events-none"
                style={{
                  transform: `translate(${joystickThumb.x}px, ${joystickThumb.y}px)`,
                }}
              />
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onPointerDown={() => {
                  soundEngine.unlock();
                  touchInputRef.current.passPressed = true;
                  if (kind === "online" && onSendInput) onSendInput(readP1Input());
                }}
                onPointerUp={() => {
                  touchInputRef.current.passPressed = false;
                }}
                onPointerCancel={() => {
                  touchInputRef.current.passPressed = false;
                }}
                className="w-14 h-14 rounded-full bg-slate-800 border border-white/15 active:bg-blue-500 font-display font-bold text-xs touch-none"
              >
                PASSE
              </button>
              <button
                type="button"
                onPointerDown={() => {
                  soundEngine.unlock();
                  touchInputRef.current.slidePressed = true;
                  if (kind === "online" && onSendInput) onSendInput(readP1Input());
                }}
                onPointerUp={() => {
                  touchInputRef.current.slidePressed = false;
                }}
                onPointerCancel={() => {
                  touchInputRef.current.slidePressed = false;
                }}
                className="w-14 h-14 rounded-full bg-slate-800 border border-white/15 active:bg-amber-500 font-display font-bold text-xs touch-none"
              >
                TACLE
              </button>
              <button
                type="button"
                onPointerDown={() => {
                  soundEngine.unlock();
                  touchInputRef.current.sprint = true;
                  if (kind === "online" && onSendInput) onSendInput(readP1Input());
                }}
                onPointerUp={() => {
                  touchInputRef.current.sprint = false;
                }}
                onPointerCancel={() => {
                  touchInputRef.current.sprint = false;
                }}
                className="w-14 h-14 rounded-full bg-slate-800 border border-white/15 active:bg-amber-500 font-display font-bold text-xs touch-none"
              >
                SPRINT
              </button>
              <button
                type="button"
                onPointerDown={() => {
                  soundEngine.unlock();
                  touchInputRef.current.kickHeld = true;
                  if (kind === "online" && onSendInput) onSendInput(readP1Input());
                }}
                onPointerUp={() => {
                  touchInputRef.current.kickHeld = false;
                  if (kind === "online" && onSendInput) onSendInput(readP1Input());
                }}
                onPointerCancel={() => {
                  touchInputRef.current.kickHeld = false;
                }}
                className="w-16 h-16 rounded-full bg-emerald-500 active:bg-emerald-400 text-slate-950 font-display font-extrabold text-base shadow-lg touch-none"
              >
                TIR
              </button>
            </div>
          </div>
        )}
      </main>
    </div>
  );
};
