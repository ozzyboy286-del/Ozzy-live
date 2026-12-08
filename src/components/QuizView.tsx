import React, { useEffect, useMemo, useRef, useState } from "react";
import { ArrowRight, Check, Clock, Copy, Heart, RotateCcw, Sparkles, Trophy, Users } from "lucide-react";
import type { QuizQuestion, QuizTier } from "../quiz/footballDatabase.ts";
import {
  buildFullQuestionBank,
  getTierLabel,
  getTierTimeLimitSec,
  pickProgressiveQuizSet,
} from "../quiz/quizEngine.ts";
import { soundEngine } from "../game/sound.ts";

export interface QuizPlayerSnapshot {
  id: string;
  name: string;
  score: number;
  streak: number;
  answeredIndex: number | null;
  lastPointsEarned: number;
  isHost: boolean;
}

export interface QuizRoomSnapshot {
  code: string;
  phase: "LOBBY" | "QUESTION" | "REVEAL" | "FINISHED";
  questionIndex: number;
  totalQuestions: number;
  timeRemaining: number;
  question: {
    id: string;
    tier: QuizTier;
    category: string;
    prompt: string;
    options: [string, string, string, string];
    correctIndex?: number;
    explanation?: string;
  } | null;
  players: QuizPlayerSnapshot[];
}

interface QuizViewProps {
  playerName: string;
  quizRoom: QuizRoomSnapshot | null;
  clientId: string;
  onCreateQuizRoom: () => void;
  onJoinQuizRoom: (code: string) => void;
  onStartQuizRoom: (count: number) => void;
  onAnswerQuizRoom: (optionIndex: number) => void;
  onLeaveQuizRoom: () => void;
}

type SoloFormat = "classic12" | "marathon20" | "survival";

interface SoloStats {
  bestScore: number;
  bestStreak: number;
  gamesPlayed: number;
}

const QUIZ_BEST_KEY = "stade_duel_quiz_best_v1";
const OPTION_LETTERS = ["A", "B", "C", "D"] as const;

function loadSoloStats(): SoloStats {
  try {
    const raw = localStorage.getItem(QUIZ_BEST_KEY);
    if (!raw) return { bestScore: 0, bestStreak: 0, gamesPlayed: 0 };
    const parsed = JSON.parse(raw) as Partial<SoloStats>;
    return {
      bestScore: typeof parsed.bestScore === "number" ? parsed.bestScore : 0,
      bestStreak: typeof parsed.bestStreak === "number" ? parsed.bestStreak : 0,
      gamesPlayed: typeof parsed.gamesPlayed === "number" ? parsed.gamesPlayed : 0,
    };
  } catch {
    return { bestScore: 0, bestStreak: 0, gamesPlayed: 0 };
  }
}

function saveSoloStats(stats: SoloStats): void {
  try {
    localStorage.setItem(QUIZ_BEST_KEY, JSON.stringify(stats));
  } catch {
    // Ignore storage errors
  }
}

export const QuizView: React.FC<QuizViewProps> = ({
  playerName,
  quizRoom,
  clientId,
  onCreateQuizRoom,
  onJoinQuizRoom,
  onStartQuizRoom,
  onAnswerQuizRoom,
  onLeaveQuizRoom,
}) => {
  const bankSize = useMemo(() => buildFullQuestionBank().length, []);
  const [soloStats, setSoloStats] = useState<SoloStats>(() => loadSoloStats());
  const [soloFormat, setSoloFormat] = useState<SoloFormat>("classic12");

  // Solo active session state
  const [soloQuestions, setSoloQuestions] = useState<QuizQuestion[] | null>(null);
  const [soloIndex, setSoloIndex] = useState(0);
  const [soloScore, setSoloScore] = useState(0);
  const [soloStreak, setSoloStreak] = useState(0);
  const [soloBestRunStreak, setSoloBestRunStreak] = useState(0);
  const [soloCorrectCount, setSoloCorrectCount] = useState(0);
  const [soloLives, setSoloLives] = useState(3);
  const [soloSelected, setSoloSelected] = useState<number | null>(null);
  const [soloRevealed, setSoloRevealed] = useState(false);
  const [soloTimedOut, setSoloTimedOut] = useState(false);
  const [soloTimeLeft, setSoloTimeLeft] = useState(18);
  const [soloFinished, setSoloFinished] = useState(false);
  const [isNewRecord, setIsNewRecord] = useState(false);

  // Solo jokers (1 use per game)
  const [joker5050Used, setJoker5050Used] = useState(false);
  const [jokerTimeUsed, setJokerTimeUsed] = useState(false);
  const [eliminatedIndices, setEliminatedIndices] = useState<number[]>([]);

  // Multiplayer room UI helpers
  const [joinCode, setJoinCode] = useState("");
  const [duelCount, setDuelCount] = useState<number>(12);
  const [copiedCode, setCopiedCode] = useState(false);
  const prevOnlinePhaseRef = useRef<string | null>(null);

  const currentSoloQ = soloQuestions ? soloQuestions[soloIndex] || null : null;

  const startSoloQuiz = (format: SoloFormat) => {
    soundEngine.unlock();
    const count = format === "marathon20" ? 20 : format === "survival" ? 30 : 12;
    const set = pickProgressiveQuizSet(count);
    setSoloFormat(format);
    setSoloQuestions(set);
    setSoloIndex(0);
    setSoloScore(0);
    setSoloStreak(0);
    setSoloBestRunStreak(0);
    setSoloCorrectCount(0);
    setSoloLives(3);
    setSoloSelected(null);
    setSoloRevealed(false);
    setSoloTimedOut(false);
    setSoloTimeLeft(set[0] ? getTierTimeLimitSec(set[0].tier) : 18);
    setSoloFinished(false);
    setIsNewRecord(false);
    setJoker5050Used(false);
    setJokerTimeUsed(false);
    setEliminatedIndices([]);
  };

  const finalizeSoloRun = (finalScore: number, bestRunStreak: number) => {
    const prev = loadSoloStats();
    const recordBroken = finalScore > prev.bestScore;
    const next: SoloStats = {
      bestScore: Math.max(prev.bestScore, finalScore),
      bestStreak: Math.max(prev.bestStreak, bestRunStreak),
      gamesPlayed: prev.gamesPlayed + 1,
    };
    saveSoloStats(next);
    setSoloStats(next);
    setIsNewRecord(recordBroken && finalScore > 0);
    setSoloFinished(true);
  };

  // Solo countdown timer
  useEffect(() => {
    if (!soloQuestions || soloFinished || soloRevealed || !currentSoloQ) return;
    const id = window.setInterval(() => {
      setSoloTimeLeft((prev) => {
        if (prev <= 1) {
          window.clearInterval(id);
          soundEngine.play("post");
          setSoloTimedOut(true);
          setSoloRevealed(true);
          setSoloStreak(0);
          if (soloFormat === "survival") {
            setSoloLives((l) => Math.max(0, l - 1));
          }
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [soloQuestions, soloFinished, soloRevealed, currentSoloQ, soloFormat]);

  // Sound feedback when online duel transitions into REVEAL
  useEffect(() => {
    if (!quizRoom) {
      prevOnlinePhaseRef.current = null;
      return;
    }
    const prevPhase = prevOnlinePhaseRef.current;
    prevOnlinePhaseRef.current = quizRoom.phase;
    if (prevPhase === "QUESTION" && quizRoom.phase === "REVEAL" && quizRoom.question) {
      const me = quizRoom.players.find((p) => p.id === clientId);
      if (me && me.answeredIndex === quizRoom.question.correctIndex) {
        soundEngine.play("powerup");
      } else {
        soundEngine.play("post");
      }
    }
  }, [quizRoom, clientId]);

  const handleSoloSelect = (optionIdx: number) => {
    if (!currentSoloQ || soloRevealed || eliminatedIndices.includes(optionIdx)) return;
    soundEngine.unlock();
    setSoloSelected(optionIdx);
    setSoloRevealed(true);

    if (optionIdx === currentSoloQ.correctIndex) {
      soundEngine.play("powerup");
      const nextStreak = soloStreak + 1;
      const speedBonus = soloTimeLeft * 12;
      const streakBonus = Math.min(4, nextStreak - 1) * 40;
      const earned = 100 * currentSoloQ.tier + speedBonus + streakBonus;
      setSoloScore((s) => s + earned);
      setSoloStreak(nextStreak);
      setSoloBestRunStreak((b) => Math.max(b, nextStreak));
      setSoloCorrectCount((c) => c + 1);
    } else {
      soundEngine.play("post");
      setSoloStreak(0);
      if (soloFormat === "survival") {
        setSoloLives((l) => Math.max(0, l - 1));
      }
    }
  };

  const handleSoloNext = () => {
    if (!soloQuestions) return;
    const outOfLives = soloFormat === "survival" && soloLives <= 0;
    const isLast = soloIndex + 1 >= soloQuestions.length;

    if (outOfLives || isLast) {
      finalizeSoloRun(soloScore, soloBestRunStreak);
      return;
    }

    const nextIdx = soloIndex + 1;
    const nextQ = soloQuestions[nextIdx];
    setSoloIndex(nextIdx);
    setSoloSelected(null);
    setSoloRevealed(false);
    setSoloTimedOut(false);
    setEliminatedIndices([]);
    setSoloTimeLeft(getTierTimeLimitSec(nextQ.tier));
  };

  const handleUse5050 = () => {
    if (!currentSoloQ || soloRevealed || joker5050Used) return;
    const wrongIndices = [0, 1, 2, 3].filter((i) => i !== currentSoloQ.correctIndex);
    const shuffled = [...wrongIndices].sort(() => Math.random() - 0.5).slice(0, 2);
    setEliminatedIndices(shuffled);
    setJoker5050Used(true);
  };

  const handleUseExtraTime = () => {
    if (!currentSoloQ || soloRevealed || jokerTimeUsed) return;
    setSoloTimeLeft((t) => t + 10);
    setJokerTimeUsed(true);
  };

  const handleCopyQuizCode = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedCode(true);
      window.setTimeout(() => setCopiedCode(false), 1800);
    } catch {
      // Clipboard blocked
    }
  };

  // ============================================================================
  // ONLINE MULTIPLAYER QUIZ DUEL VIEW
  // ============================================================================
  if (quizRoom) {
    const me = quizRoom.players.find((p) => p.id === clientId);
    const isHost = Boolean(me?.isHost);
    const q = quizRoom.question;
    const tierMaxSec = q ? getTierTimeLimitSec(q.tier) : 15;
    const timerPct = q ? Math.max(0, Math.min(100, (quizRoom.timeRemaining / tierMaxSec) * 100)) : 0;

    return (
      <section className="max-w-5xl mx-auto px-4 sm:px-6 py-10 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-xs font-semibold text-emerald-400">
              Duel Quiz en direct · Salon {quizRoom.code}
            </p>
            <h1 className="font-display text-4xl font-extrabold text-white tracking-tight">
              {quizRoom.phase === "LOBBY"
                ? "Salle d'attente du Quiz"
                : quizRoom.phase === "FINISHED"
                ? "Classement final du Duel"
                : `Question ${quizRoom.questionIndex + 1} sur ${quizRoom.totalQuestions}`}
            </h1>
          </div>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => handleCopyQuizCode(quizRoom.code)}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-[#131C26] border border-white/10 hover:border-emerald-500/40 text-xs font-mono text-white cursor-pointer"
            >
              {copiedCode ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5 text-slate-400" />}
              <span>{copiedCode ? "Code copié" : `Code : ${quizRoom.code}`}</span>
            </button>

            <button
              type="button"
              onClick={onLeaveQuizRoom}
              className="px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-200 cursor-pointer"
            >
              Quitter
            </button>
          </div>
        </div>

        {quizRoom.phase === "LOBBY" && (
          <div className="grid grid-cols-1 md:grid-cols-12 gap-6">
            <div className="md:col-span-7 bg-[#131C26] border border-white/10 rounded-xl p-6 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-2xl font-bold text-white">
                  Participants ({quizRoom.players.length})
                </h2>
                <span className="font-mono text-sm font-bold text-emerald-400">{quizRoom.code}</span>
              </div>

              <div className="divide-y divide-white/5">
                {quizRoom.players.map((p) => (
                  <div key={p.id} className="py-3 flex items-center justify-between text-sm">
                    <span className="font-medium text-white">
                      {p.name}
                      {p.id === clientId ? " (Vous)" : ""}
                    </span>
                    <span className="text-xs text-slate-400">
                      {p.isHost ? "Hôte" : "Prêt"}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div className="md:col-span-5 bg-[#131C26] border border-white/10 rounded-xl p-6 flex flex-col justify-between gap-5">
              <div className="space-y-3">
                <h2 className="font-display text-2xl font-bold text-white">
                  Paramètres de la partie
                </h2>
                <p className="text-xs text-slate-400 leading-relaxed">
                  Les questions démarrent au Palier 1 (Échauffement) et montent progressivement jusqu'au Palier 4 (Légende). La rapidité et les séries rapportent des points bonus.
                </p>

                {isHost && (
                  <div className="pt-2">
                    <span className="block text-xs font-medium text-slate-400 mb-1.5">
                      Nombre de questions
                    </span>
                    <div className="grid grid-cols-3 gap-1 p-1 bg-slate-900 rounded-lg">
                      {[8, 12, 16].map((cnt) => (
                        <button
                          key={cnt}
                          type="button"
                          onClick={() => setDuelCount(cnt)}
                          className={`py-2 text-xs font-semibold rounded-md cursor-pointer ${
                            duelCount === cnt
                              ? "bg-slate-700 text-white"
                              : "text-slate-400 hover:text-white"
                          }`}
                        >
                          {cnt} questions
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {isHost ? (
                <button
                  type="button"
                  onClick={() => {
                    soundEngine.unlock();
                    onStartQuizRoom(duelCount);
                  }}
                  className="w-full py-3 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-sm transition-colors cursor-pointer"
                >
                  Lancer le Quiz ({duelCount} questions)
                </button>
              ) : (
                <div className="p-3.5 rounded-lg bg-slate-900 text-xs text-slate-300 text-center">
                  En attente de l'hôte pour démarrer le duel...
                </div>
              )}
            </div>
          </div>
        )}

        {(quizRoom.phase === "QUESTION" || quizRoom.phase === "REVEAL") && q && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-8 bg-[#131C26] border border-white/10 rounded-xl p-6 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
                <span className="font-semibold text-emerald-400">
                  {getTierLabel(q.tier)} · {q.category}
                </span>
                <span className="font-mono tabular-nums text-sm font-bold text-white">
                  {quizRoom.phase === "REVEAL" ? "Réponse" : `${quizRoom.timeRemaining}s`}
                </span>
              </div>

              <div className="w-full h-1.5 bg-slate-900 rounded-full overflow-hidden">
                <div
                  className={`h-full transition-all duration-300 ${
                    quizRoom.phase === "REVEAL"
                      ? "bg-slate-600"
                      : quizRoom.timeRemaining <= 4
                      ? "bg-rose-500"
                      : quizRoom.timeRemaining <= 8
                      ? "bg-amber-400"
                      : "bg-emerald-500"
                  }`}
                  style={{ width: `${quizRoom.phase === "REVEAL" ? 0 : timerPct}%` }}
                />
              </div>

              <h2 className="font-display text-2xl sm:text-3xl font-bold text-white leading-snug">
                {q.prompt}
              </h2>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {q.options.map((opt, idx) => {
                  const isMyPick = me?.answeredIndex === idx;
                  const isReveal = quizRoom.phase === "REVEAL";
                  const isCorrect = isReveal && q.correctIndex === idx;
                  const isWrongPick = isReveal && isMyPick && q.correctIndex !== idx;

                  let btnClass =
                    "bg-slate-900 border-white/10 hover:border-emerald-500/50 text-slate-100";
                  if (isCorrect) {
                    btnClass = "bg-emerald-500/20 border-emerald-400 text-white";
                  } else if (isWrongPick) {
                    btnClass = "bg-rose-500/20 border-rose-400 text-rose-100";
                  } else if (isMyPick) {
                    btnClass = "bg-amber-500/15 border-amber-400 text-white";
                  }

                  return (
                    <button
                      key={idx}
                      type="button"
                      disabled={quizRoom.phase !== "QUESTION" || me?.answeredIndex !== null}
                      onClick={() => {
                        soundEngine.unlock();
                        onAnswerQuizRoom(idx);
                      }}
                      className={`text-left px-4 py-3.5 rounded-lg border transition-colors flex items-center gap-3 cursor-pointer disabled:cursor-default ${btnClass}`}
                    >
                      <span className="font-mono text-xs font-bold text-slate-400 shrink-0">
                        {OPTION_LETTERS[idx]}
                      </span>
                      <span className="text-sm font-medium leading-snug">{opt}</span>
                    </button>
                  );
                })}
              </div>

              {quizRoom.phase === "REVEAL" && q.explanation && (
                <div className="p-4 rounded-lg bg-slate-900 border border-white/10 text-sm text-slate-300">
                  {q.explanation}
                </div>
              )}
            </div>

            <div className="lg:col-span-4 bg-[#131C26] border border-white/10 rounded-xl p-5 space-y-3">
              <h3 className="font-display text-xl font-bold text-white">
                Classement en direct
              </h3>
              <div className="divide-y divide-white/5">
                {quizRoom.players.map((p, rank) => (
                  <div key={p.id} className="py-2.5 flex items-center justify-between gap-2 text-sm">
                    <div className="min-w-0">
                      <p className="font-medium text-white truncate">
                        {rank + 1}. {p.name}
                        {p.id === clientId ? " (Vous)" : ""}
                      </p>
                      <p className="text-xs text-slate-400 font-mono tabular-nums">
                        {quizRoom.phase === "QUESTION"
                          ? p.answeredIndex !== null
                            ? "A répondu"
                            : "Réfléchit..."
                          : p.lastPointsEarned > 0
                          ? `+${p.lastPointsEarned} pts · Série ×${p.streak}`
                          : "0 pt"}
                      </p>
                    </div>
                    <span className="font-mono tabular-nums font-bold text-emerald-400 shrink-0">
                      {p.score}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {quizRoom.phase === "FINISHED" && (
          <div className="bg-[#131C26] border border-white/10 rounded-xl p-6 sm:p-8 space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <p className="text-xs font-semibold text-emerald-400">Fin du duel</p>
                <h2 className="font-display text-3xl font-extrabold text-white">
                  {quizRoom.players[0]
                    ? `Victoire de ${quizRoom.players[0].name}`
                    : "Partie terminée"}
                </h2>
              </div>

              <div className="flex items-center gap-3">
                {isHost && (
                  <button
                    type="button"
                    onClick={() => onStartQuizRoom(duelCount)}
                    className="px-5 py-2.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs cursor-pointer"
                  >
                    Rejouer
                  </button>
                )}
                <button
                  type="button"
                  onClick={onLeaveQuizRoom}
                  className="px-4 py-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-white text-xs font-semibold cursor-pointer"
                >
                  Retour au menu Quiz
                </button>
              </div>
            </div>

            <div className="divide-y divide-white/5 border-t border-white/10">
              {quizRoom.players.map((p, idx) => (
                <div key={p.id} className="py-3.5 flex items-center justify-between text-sm">
                  <div className="flex items-center gap-3">
                    <span className="font-mono text-xs font-bold text-slate-400 w-6">
                      #{idx + 1}
                    </span>
                    <span className="font-semibold text-white">
                      {p.name}
                      {p.id === clientId ? " (Vous)" : ""}
                    </span>
                  </div>
                  <span className="font-mono tabular-nums font-bold text-emerald-400">
                    {p.score} pts
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>
    );
  }

  // ============================================================================
  // SOLO PROGRESSIVE QUIZ - ACTIVE / FINISHED
  // ============================================================================
  if (soloQuestions) {
    if (soloFinished) {
      const answeredTotal = soloFormat === "survival" ? soloIndex + 1 : soloQuestions.length;
      const accuracy = answeredTotal > 0 ? Math.round((soloCorrectCount / answeredTotal) * 100) : 0;

      return (
        <section className="max-w-3xl mx-auto px-4 sm:px-6 py-10">
          <div className="bg-[#131C26] border border-white/10 rounded-xl p-8 space-y-6">
            <div className="space-y-2">
              <p className="text-xs font-semibold text-emerald-400">
                {isNewRecord ? "Nouveau record personnel" : "Bilan de la session"}
              </p>
              <h1 className="font-display text-4xl font-extrabold text-white tracking-tight">
                {soloFormat === "survival" && soloLives <= 0
                  ? "Fin du mode Survie"
                  : "Quiz terminé !"}
              </h1>
              <p className="text-sm text-slate-400">
                Joueur : {playerName || "jboy Ozzy"} · Mode{" "}
                {soloFormat === "classic12"
                  ? "Classique 12"
                  : soloFormat === "marathon20"
                  ? "Grand Chelem 20"
                  : "Survie (3 vies)"}
              </p>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 border-y border-white/10 py-5">
              <div>
                <p className="text-xs text-slate-400">Score final</p>
                <p className="font-mono tabular-nums text-2xl font-bold text-emerald-400 mt-1">
                  {soloScore}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-400">Bonnes réponses</p>
                <p className="font-mono tabular-nums text-2xl font-bold text-white mt-1">
                  {soloCorrectCount}/{answeredTotal}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-400">Précision</p>
                <p className="font-mono tabular-nums text-2xl font-bold text-white mt-1">
                  {accuracy}%
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-400">Meilleure série</p>
                <p className="font-mono tabular-nums text-2xl font-bold text-amber-400 mt-1">
                  ×{soloBestRunStreak}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => startSoloQuiz(soloFormat)}
                className="inline-flex items-center gap-2 px-5 py-3 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-sm cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
                <span>Rejouer</span>
              </button>
              <button
                type="button"
                onClick={() => setSoloQuestions(null)}
                className="px-5 py-3 rounded-lg bg-slate-800 hover:bg-slate-700 text-white text-sm font-semibold cursor-pointer"
              >
                Retour au menu Quiz
              </button>
            </div>
          </div>
        </section>
      );
    }

    if (currentSoloQ) {
      const tierLimit = getTierTimeLimitSec(currentSoloQ.tier);
      const timerPct = Math.max(0, Math.min(100, (soloTimeLeft / tierLimit) * 100));
      const outOfLives = soloFormat === "survival" && soloLives <= 0;
      const isLastQuestion = soloIndex + 1 >= soloQuestions.length;

      return (
        <section className="max-w-3xl mx-auto px-4 sm:px-6 py-10 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
            <span className="font-semibold text-emerald-400">
              {getTierLabel(currentSoloQ.tier)} · {currentSoloQ.category} · Question{" "}
              {soloIndex + 1}/{soloQuestions.length}
            </span>

            <div className="flex items-center gap-4 font-mono tabular-nums">
              {soloFormat === "survival" && (
                <span className="inline-flex items-center gap-1 text-rose-400 font-bold">
                  <Heart className="w-3.5 h-3.5 fill-rose-400" />
                  {soloLives}
                </span>
              )}
              <span className="text-amber-400 font-semibold">Série ×{soloStreak}</span>
              <span className="text-white font-bold">{soloScore} pts</span>
              <button
                type="button"
                onClick={() => setSoloQuestions(null)}
                className="font-sans text-slate-400 hover:text-white cursor-pointer"
              >
                Quitter
              </button>
            </div>
          </div>

          <div className="bg-[#131C26] border border-white/10 rounded-xl p-6 sm:p-8 space-y-6">
            <div className="flex items-center justify-between gap-4">
              <div className="flex-1 h-1.5 bg-slate-900 rounded-full overflow-hidden">
                <div
                  className={`h-full transition-all duration-500 ${
                    soloRevealed
                      ? "bg-slate-600"
                      : soloTimeLeft <= 4
                      ? "bg-rose-500"
                      : soloTimeLeft <= 8
                      ? "bg-amber-400"
                      : "bg-emerald-500"
                  }`}
                  style={{ width: `${soloRevealed ? 0 : timerPct}%` }}
                />
              </div>
              <span className="font-mono tabular-nums text-sm font-bold text-white shrink-0 w-9 text-right">
                {soloTimeLeft}s
              </span>
            </div>

            <h2 className="font-display text-2xl sm:text-3xl font-bold text-white leading-snug">
              {currentSoloQ.prompt}
            </h2>

            {/* Jokers Row */}
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                disabled={joker5050Used || soloRevealed}
                onClick={handleUse5050}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 border border-white/10 hover:border-emerald-500/40 text-xs font-semibold text-slate-200 disabled:opacity-40 cursor-pointer disabled:cursor-default"
              >
                <Sparkles className="w-3.5 h-3.5 text-amber-400" />
                <span>Joker 50/50</span>
              </button>

              <button
                type="button"
                disabled={jokerTimeUsed || soloRevealed}
                onClick={handleUseExtraTime}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 border border-white/10 hover:border-emerald-500/40 text-xs font-semibold text-slate-200 disabled:opacity-40 cursor-pointer disabled:cursor-default"
              >
                <Clock className="w-3.5 h-3.5 text-emerald-400" />
                <span>Joker +10s</span>
              </button>
            </div>

            {/* Options Grid */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {currentSoloQ.options.map((opt, idx) => {
                const isEliminated = eliminatedIndices.includes(idx);
                const isPicked = soloSelected === idx;
                const isCorrect = soloRevealed && idx === currentSoloQ.correctIndex;
                const isWrong = soloRevealed && isPicked && idx !== currentSoloQ.correctIndex;

                let cardStyle =
                  "bg-slate-900 border-white/10 hover:border-emerald-500/50 text-slate-100";
                if (isEliminated) {
                  cardStyle = "bg-slate-900/40 border-white/5 text-slate-600 line-through";
                } else if (isCorrect) {
                  cardStyle = "bg-emerald-500/20 border-emerald-400 text-white";
                } else if (isWrong) {
                  cardStyle = "bg-rose-500/20 border-rose-400 text-rose-100";
                }

                return (
                  <button
                    key={idx}
                    type="button"
                    disabled={soloRevealed || isEliminated}
                    onClick={() => handleSoloSelect(idx)}
                    className={`text-left px-4 py-3.5 rounded-lg border transition-colors flex items-center gap-3 cursor-pointer disabled:cursor-default ${cardStyle}`}
                  >
                    <span className="font-mono text-xs font-bold text-slate-400 shrink-0">
                      {OPTION_LETTERS[idx]}
                    </span>
                    <span className="text-sm font-medium leading-snug">{opt}</span>
                  </button>
                );
              })}
            </div>

            {soloRevealed && (
              <div className="space-y-4 pt-1">
                <div className="p-4 rounded-lg bg-slate-900 border border-white/10 space-y-1">
                  <p
                    className={`text-xs font-bold ${
                      soloSelected === currentSoloQ.correctIndex
                        ? "text-emerald-400"
                        : "text-rose-400"
                    }`}
                  >
                    {soloTimedOut
                      ? "Temps écoulé"
                      : soloSelected === currentSoloQ.correctIndex
                      ? "Bonne réponse !"
                      : "Mauvaise réponse"}
                  </p>
                  <p className="text-sm text-slate-300 leading-relaxed">
                    {currentSoloQ.explanation}
                  </p>
                </div>

                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={handleSoloNext}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-sm cursor-pointer"
                  >
                    <span>
                      {outOfLives || isLastQuestion ? "Voir les résultats" : "Question suivante"}
                    </span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            )}
          </div>
        </section>
      );
    }
  }

  // ============================================================================
  // QUIZ LANDING PAGE (SOLO PROGRESSIVE + ONLINE QUIZ DUEL)
  // ============================================================================
  return (
    <section className="max-w-6xl mx-auto px-4 sm:px-6 py-10 space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-2 max-w-2xl">
          <p className="text-xs font-semibold text-emerald-400">
            Encyclopédie Football · {bankSize}+ questions vérifiées · Jouable hors ligne
          </p>
          <h1 className="font-display text-4xl sm:text-5xl font-extrabold text-white tracking-tight">
            Quiz Football Progressif
          </h1>
          <p className="text-sm sm:text-base text-slate-300 leading-relaxed">
            Testez votre culture du vrai football sur les grands joueurs, clubs actuels, stades mythiques, Ligues des Champions, Coupes du Monde et CAN. Plus vous avancez, plus les questions se corsent.
          </p>
        </div>

        <div className="flex items-center gap-6 text-right font-mono tabular-nums">
          <div>
            <p className="text-xs font-sans text-slate-400">Record Solo</p>
            <p className="text-xl font-bold text-emerald-400">{soloStats.bestScore} pts</p>
          </div>
          <div>
            <p className="text-xs font-sans text-slate-400">Série max</p>
            <p className="text-xl font-bold text-amber-400">×{soloStats.bestStreak}</p>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left: Solo Progressive Card */}
        <div className="lg:col-span-7 bg-[#131C26] border border-white/10 rounded-xl p-6 space-y-5 flex flex-col justify-between">
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-3">
              <h2 className="font-display text-2xl font-bold text-white">
                Solo Progressif (Hors ligne)
              </h2>
              <Trophy className="w-5 h-5 text-emerald-400 shrink-0" />
            </div>

            <p className="text-sm text-slate-300 leading-relaxed">
              Grimpez les 4 paliers — Échauffement, Titulaire, Capitaine puis Légende — avec 2 jokers tactiques (50/50 et +10s) utilisables une fois par partie.
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {(
                [
                  {
                    id: "classic12",
                    title: "Classique 12",
                    desc: "12 questions · 4 paliers",
                  },
                  {
                    id: "marathon20",
                    title: "Grand Chelem",
                    desc: "20 questions · Score max",
                  },
                  {
                    id: "survival",
                    title: "Survie · 3 vies",
                    desc: "Jusqu'à 30 questions",
                  },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setSoloFormat(opt.id)}
                  className={`text-left p-3.5 rounded-lg border transition-colors cursor-pointer ${
                    soloFormat === opt.id
                      ? "bg-emerald-500/15 border-emerald-400 text-white"
                      : "bg-slate-900 border-white/10 text-slate-300 hover:border-white/25"
                  }`}
                >
                  <p className="text-sm font-bold">{opt.title}</p>
                  <p className="text-xs text-slate-400 mt-1">{opt.desc}</p>
                </button>
              ))}
            </div>
          </div>

          <button
            type="button"
            onClick={() => startSoloQuiz(soloFormat)}
            className="w-full py-3.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-sm transition-colors inline-flex items-center justify-center gap-2 cursor-pointer"
          >
            <span>Démarrer le Quiz Solo</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>

        {/* Right: Multiplayer Live Quiz Duel */}
        <div className="lg:col-span-5 bg-[#131C26] border border-white/10 rounded-xl p-6 space-y-5 flex flex-col justify-between">
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-3">
              <h2 className="font-display text-2xl font-bold text-white">
                Duel Quiz en Ligne
              </h2>
              <Users className="w-5 h-5 text-amber-400 shrink-0" />
            </div>

            <p className="text-sm text-slate-300 leading-relaxed">
              Affrontez vos amis en temps réel sur la même série de questions progressives. La vitesse et la précision font la différence.
            </p>

            <button
              type="button"
              onClick={() => {
                soundEngine.unlock();
                onCreateQuizRoom();
              }}
              className="w-full py-3 rounded-lg bg-slate-800 hover:bg-slate-700 border border-white/10 text-white font-bold text-sm transition-colors cursor-pointer"
            >
              Créer un salon Quiz
            </button>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!joinCode.trim()) return;
              soundEngine.unlock();
              onJoinQuizRoom(joinCode.trim().toUpperCase());
            }}
            className="pt-4 border-t border-white/10 space-y-2.5"
          >
            <label className="block text-xs font-medium text-slate-400">
              Rejoindre un duel avec un code
            </label>
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={joinCode}
                onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                maxLength={6}
                placeholder="Code (ex. A4M9)"
                className="flex-1 min-w-0 bg-slate-900 border border-white/10 rounded-lg px-3.5 py-2.5 text-sm font-mono uppercase text-white placeholder:text-slate-500 focus:outline-none focus:border-emerald-500"
              />
              <button
                type="submit"
                className="px-4 py-2.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs whitespace-nowrap shrink-0 cursor-pointer"
              >
                Rejoindre
              </button>
            </div>
          </form>
        </div>
      </div>

      {/* Progressive Tiers Overview */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {(
          [
            {
              tier: "Palier 1 · Échauffement",
              time: "18s",
              desc: "Derniers clubs de stars (Messi, Ronaldo, Mbappé), nations phares et stades célèbres.",
            },
            {
              tier: "Palier 2 · Titulaire",
              time: "15s",
              desc: "Vainqueurs de Ligue des Champions, derbies historiques et numéros de maillot.",
            },
            {
              tier: "Palier 3 · Capitaine",
              time: "13s",
              desc: "Clubs pièges (où un joueur n'a jamais signé), surnoms et finales de CAN / Euro.",
            },
            {
              tier: "Palier 4 · Légende",
              time: "11s",
              desc: "Records de Ballons d'Or, finales anciennes de Coupe du Monde et statistiques d'élite.",
            },
          ] as const
        ).map((item) => (
          <div
            key={item.tier}
            className="bg-[#131C26] border border-white/10 rounded-xl p-4 space-y-1.5"
          >
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-emerald-400">{item.tier}</span>
              <span className="font-mono text-slate-400">{item.time}</span>
            </div>
            <p className="text-xs text-slate-400 leading-relaxed">{item.desc}</p>
          </div>
        ))}
      </div>
    </section>
  );
};
