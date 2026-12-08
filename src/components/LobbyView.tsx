import React, { useEffect, useState } from "react";
import { ArrowRight, RefreshCw, Users } from "lucide-react";
import type {
  BotDifficulty,
  MatchAppearance,
  MatchMode,
  RoomSummary,
  StadiumTheme,
  TieBreakerMode,
} from "../game/types.ts";
import { DEFAULT_APPEARANCE } from "../game/engine.ts";
import { LeaderboardView } from "./LeaderboardView.tsx";
import { QuizView, type QuizRoomSnapshot } from "./QuizView.tsx";

type NavTab = "play" | "rooms" | "quiz" | "leaderboard" | "rules";
type SetupKind = "online" | "ai" | "local2p";

interface LobbyViewProps {
  playerName: string;
  playerNumber: number;
  onChangeProfile: (name: string, number: number) => void;
  errorMessage: string | null;
  onCreateRoom: (opts: {
    roomName: string;
    mode: MatchMode;
    withGoalies: boolean;
    powerUpsEnabled: boolean;
    tieBreaker: TieBreakerMode;
    appearance: MatchAppearance;
    durationSec: number;
    isPublic: boolean;
  }) => void;
  onJoinRoom: (code: string) => void;
  onStartLocalMatch: (opts: {
    kind: "ai" | "local2p";
    mode: MatchMode;
    withGoalies: boolean;
    powerUpsEnabled: boolean;
    tieBreaker: TieBreakerMode;
    appearance: MatchAppearance;
    durationSec: number;
    difficulty: BotDifficulty;
  }) => void;
  quizRoom: QuizRoomSnapshot | null;
  clientId: string;
  onCreateQuizRoom: () => void;
  onJoinQuizRoom: (code: string) => void;
  onStartQuizRoom: (count: number) => void;
  onAnswerQuizRoom: (optionIndex: number) => void;
  onLeaveQuizRoom: () => void;
}

const STADIUM_HERO_IMG = "/src/assets/images/stadium_night_hero_1796765469577.jpg";
const BLUE_SWATCHES = ["#2563EB", "#0284C7", "#059669", "#7C3AED"];
const RED_SWATCHES = ["#E11D48", "#EA580C", "#D97706", "#334155"];

export const LobbyView: React.FC<LobbyViewProps> = ({
  playerName,
  playerNumber,
  onChangeProfile,
  errorMessage,
  onCreateRoom,
  onJoinRoom,
  onStartLocalMatch,
  quizRoom,
  clientId,
  onCreateQuizRoom,
  onJoinQuizRoom,
  onStartQuizRoom,
  onAnswerQuizRoom,
  onLeaveQuizRoom,
}) => {
  const [activeTab, setActiveTab] = useState<NavTab>("play");
  const [setupKind, setSetupKind] = useState<SetupKind>("online");
  const [mode, setMode] = useState<MatchMode>("2v2");
  const [withGoalies, setWithGoalies] = useState(true);
  const [powerUpsEnabled, setPowerUpsEnabled] = useState(true);
  const [tieBreaker, setTieBreaker] = useState<TieBreakerMode>("penalties");
  const [stadium, setStadium] = useState<StadiumTheme>("classic");
  const [blueColor, setBlueColor] = useState(DEFAULT_APPEARANCE.blueColor);
  const [redColor, setRedColor] = useState(DEFAULT_APPEARANCE.redColor);
  const [durationSec, setDurationSec] = useState(120);
  const [difficulty, setDifficulty] = useState<BotDifficulty>("pro");
  const [roomName, setRoomName] = useState("");
  const [isPublic, setIsPublic] = useState(true);
  const [joinCode, setJoinCode] = useState("");
  const [imgFailed, setImgFailed] = useState(false);

  const [publicRooms, setPublicRooms] = useState<RoomSummary[]>([]);
  const [loadingRooms, setLoadingRooms] = useState(false);

  const appearance: MatchAppearance = { stadium, blueColor, redColor };

  const fetchRooms = async () => {
    setLoadingRooms(true);
    try {
      const resp = await fetch("/api/rooms");
      if (resp.ok) {
        const data = (await resp.json()) as { rooms?: RoomSummary[] };
        setPublicRooms(Array.isArray(data.rooms) ? data.rooms : []);
      }
    } catch {
      // Ignore transient poll errors
    } finally {
      setLoadingRooms(false);
    }
  };

  useEffect(() => {
    if (activeTab === "rooms" || activeTab === "play") {
      void fetchRooms();
    }
  }, [activeTab]);

  useEffect(() => {
    if (quizRoom) {
      setActiveTab("quiz");
    }
  }, [quizRoom]);

  const handleLaunchSetup = (e: React.FormEvent) => {
    e.preventDefault();
    if (setupKind === "online") {
      onCreateRoom({
        roomName: roomName.trim() || `Match de ${playerName || "jboy Ozzy"}`,
        mode,
        withGoalies,
        powerUpsEnabled,
        tieBreaker,
        appearance,
        durationSec,
        isPublic,
      });
    } else {
      onStartLocalMatch({
        kind: setupKind,
        mode: setupKind === "local2p" ? "1v1" : mode,
        withGoalies,
        powerUpsEnabled,
        tieBreaker,
        appearance,
        durationSec,
        difficulty,
      });
    }
  };

  const handleQuickJoin = (e: React.FormEvent) => {
    e.preventDefault();
    if (!joinCode.trim()) return;
    onJoinRoom(joinCode.trim().toUpperCase());
  };

  return (
    <div className="min-h-screen bg-[#0B1118] text-slate-100 flex flex-col">
      {/* 3-Zone Top Bar Contract */}
      <header className="border-b border-white/10 bg-[#0B1118]/95 backdrop-blur-sm sticky top-0 z-30">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-4 flex items-center justify-between gap-8">
          <button
            type="button"
            onClick={() => setActiveTab("play")}
            className="font-display text-2xl font-extrabold tracking-tight text-white whitespace-nowrap shrink-0 cursor-pointer"
          >
            Stade Duel
          </button>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium">
            {(
              [
                { id: "play", label: "Jouer" },
                { id: "rooms", label: "Salons" },
                { id: "quiz", label: "Quiz" },
                { id: "leaderboard", label: "Classement" },
                { id: "rules", label: "Règles" },
              ] as const
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`whitespace-nowrap shrink-0 pb-0.5 transition-colors cursor-pointer ${
                  activeTab === item.id
                    ? "text-white border-b-2 border-emerald-400"
                    : "text-slate-400 hover:text-white"
                }`}
              >
                {item.label}
              </button>
            ))}
          </nav>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => {
                setActiveTab("play");
                setSetupKind("online");
                onCreateRoom({
                  roomName: roomName.trim() || `Match de ${playerName || "jboy Ozzy"}`,
                  mode,
                  withGoalies,
                  powerUpsEnabled,
                  tieBreaker,
                  appearance,
                  durationSec,
                  isPublic,
                });
              }}
              className="px-4 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-xs transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Créer un salon
            </button>
          </div>
        </div>

        <div className="flex md:hidden items-center justify-around border-t border-white/5 px-2 py-2 text-xs font-medium">
          {(
            [
              { id: "play", label: "Jouer" },
              { id: "rooms", label: "Salons" },
              { id: "quiz", label: "Quiz" },
              { id: "leaderboard", label: "Classement" },
              { id: "rules", label: "Règles" },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              className={`px-3 py-1.5 rounded-md whitespace-nowrap ${
                activeTab === item.id ? "text-emerald-400 font-semibold" : "text-slate-400"
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </header>

      {errorMessage && (
        <div className="max-w-6xl w-full mx-auto px-4 sm:px-6 pt-4">
          <div className="px-4 py-3 rounded-lg bg-rose-500/15 border border-rose-500/30 text-sm text-rose-200">
            {errorMessage}
          </div>
        </div>
      )}

      <main className="flex-1">
        {activeTab === "play" && (
          <>
            <section className="relative border-b border-white/10 overflow-hidden">
              <div className="absolute inset-0 bg-gradient-to-br from-[#0F2C1E] via-[#0B1118] to-[#0B1118]">
                {!imgFailed && (
                  <img
                    src={STADIUM_HERO_IMG}
                    alt="Terrain de football éclairé de nuit sous les projecteurs"
                    referrerPolicy="no-referrer"
                    onError={() => setImgFailed(true)}
                    className="w-full h-full object-cover opacity-40"
                  />
                )}
                <div className="absolute inset-0 bg-gradient-to-r from-[#0B1118] via-[#0B1118]/88 to-[#0B1118]/65" />
              </div>

              <div className="relative max-w-6xl mx-auto px-4 sm:px-6 py-12 lg:py-14 grid grid-cols-1 lg:grid-cols-12 gap-10 items-stretch">
                {/* Left Column */}
                <div className="lg:col-span-6 flex flex-col justify-center space-y-6">
                  <div className="space-y-3">
                    <p className="text-xs font-semibold text-emerald-400 tracking-wide">
                      Football arcade multijoueur · 1v1, 2v2 & 3v3 en direct
                    </p>
                    <h1
                      className="font-display text-5xl sm:text-6xl font-extrabold text-white tracking-tight leading-[1.02]"
                      style={{ textWrap: "balance" }}
                    >
                      Prenez le terrain, défiez vos amis en direct.
                    </h1>
                    <p className="text-base text-slate-300 max-w-xl leading-relaxed">
                      Contrôle magnétique du ballon, tacles glissés, passes ciblées, bonus arcade, ralenti instantané sur chaque but et séance de tirs au but interactive.
                    </p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 max-w-lg pt-1">
                    <div className="sm:col-span-2">
                      <label className="block text-xs font-medium text-slate-400 mb-1.5">
                        Votre pseudo
                      </label>
                      <input
                        type="text"
                        value={playerName}
                        onChange={(e) => onChangeProfile(e.target.value, playerNumber)}
                        maxLength={18}
                        placeholder="jboy Ozzy"
                        className="w-full bg-[#131C26]/90 border border-white/15 rounded-lg px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-emerald-500"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-400 mb-1.5">
                        Maillot
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={99}
                        value={playerNumber}
                        onChange={(e) =>
                          onChangeProfile(
                            playerName,
                            Math.max(1, Math.min(99, Number(e.target.value) || 10))
                          )
                        }
                        className="w-full bg-[#131C26]/90 border border-white/15 rounded-lg px-3.5 py-2.5 text-sm font-mono tabular-nums text-white focus:outline-none focus:border-emerald-500"
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-5 pt-2">
                    <button
                      type="button"
                      onClick={() =>
                        onCreateRoom({
                          roomName: roomName.trim() || `Match de ${playerName || "jboy Ozzy"}`,
                          mode,
                          withGoalies,
                          powerUpsEnabled,
                          tieBreaker,
                          appearance,
                          durationSec,
                          isPublic,
                        })
                      }
                      className="inline-flex items-center gap-2.5 px-6 py-3.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <span>Créer un salon en ligne</span>
                      <ArrowRight className="w-4 h-4" />
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        onStartLocalMatch({
                          kind: "ai",
                          mode,
                          withGoalies,
                          powerUpsEnabled,
                          tieBreaker,
                          appearance,
                          durationSec,
                          difficulty,
                        })
                      }
                      className="text-sm font-semibold text-slate-200 hover:text-emerald-400 underline underline-offset-4 transition-colors whitespace-nowrap cursor-pointer"
                    >
                      Match rapide contre l'IA
                    </button>
                  </div>
                </div>

                {/* Right Column: Match Configurator Card */}
                <div className="lg:col-span-6 flex items-center">
                  <div className="w-full bg-[#131C26]/95 border border-white/10 rounded-xl p-6 space-y-4 shadow-2xl">
                    <div className="grid grid-cols-3 gap-1 p-1 bg-slate-900 rounded-lg">
                      {(
                        [
                          { id: "online", label: "En ligne" },
                          { id: "ai", label: "Solo vs IA" },
                          { id: "local2p", label: "Duel 2P" },
                        ] as const
                      ).map((tab) => (
                        <button
                          key={tab.id}
                          type="button"
                          onClick={() => setSetupKind(tab.id)}
                          className={`py-2 px-3 rounded-md text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                            setupKind === tab.id
                              ? "bg-[#1E293B] text-white shadow-sm"
                              : "text-slate-400 hover:text-white"
                          }`}
                        >
                          {tab.label}
                        </button>
                      ))}
                    </div>

                    <form onSubmit={handleLaunchSetup} className="space-y-3.5">
                      {setupKind === "online" && (
                        <div>
                          <label className="block text-xs font-medium text-slate-400 mb-1">
                            Nom du salon
                          </label>
                          <input
                            type="text"
                            value={roomName}
                            onChange={(e) => setRoomName(e.target.value)}
                            maxLength={28}
                            placeholder={`Match de ${playerName || "jboy Ozzy"}`}
                            className="w-full bg-slate-900 border border-white/10 rounded-lg px-3.5 py-2 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-emerald-500"
                          />
                        </div>
                      )}

                      <div className="grid grid-cols-2 gap-3.5">
                        <div>
                          <span className="block text-xs font-medium text-slate-400 mb-1">
                            Format
                          </span>
                          <div className="grid grid-cols-3 gap-1 p-1 bg-slate-900 rounded-lg">
                            {(["1v1", "2v2", "3v3"] as MatchMode[]).map((m) => (
                              <button
                                key={m}
                                type="button"
                                onClick={() => setMode(m)}
                                disabled={setupKind === "local2p" && m !== "1v1"}
                                className={`py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer disabled:opacity-40 ${
                                  mode === m && !(setupKind === "local2p" && m !== "1v1")
                                    ? "bg-slate-700 text-white"
                                    : "text-slate-400 hover:text-white"
                                }`}
                              >
                                {m.toUpperCase()}
                              </button>
                            ))}
                          </div>
                        </div>

                        <div>
                          <span className="block text-xs font-medium text-slate-400 mb-1">
                            Durée
                          </span>
                          <div className="grid grid-cols-3 gap-1 p-1 bg-slate-900 rounded-lg">
                            {[
                              { val: 90, label: "1m30" },
                              { val: 120, label: "2m" },
                              { val: 180, label: "3m" },
                            ].map((d) => (
                              <button
                                key={d.val}
                                type="button"
                                onClick={() => setDurationSec(d.val)}
                                className={`py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                                  durationSec === d.val
                                    ? "bg-slate-700 text-white"
                                    : "text-slate-400 hover:text-white"
                                }`}
                              >
                                {d.label}
                              </button>
                            ))}
                          </div>
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-3.5">
                        <div>
                          <span className="block text-xs font-medium text-slate-400 mb-1">
                            Terrain
                          </span>
                          <div className="grid grid-cols-3 gap-1 p-1 bg-slate-900 rounded-lg">
                            {(
                              [
                                { id: "classic", label: "Gazon" },
                                { id: "street", label: "Street" },
                                { id: "snow", label: "Polaire" },
                              ] as Array<{ id: StadiumTheme; label: string }>
                            ).map((st) => (
                              <button
                                key={st.id}
                                type="button"
                                onClick={() => setStadium(st.id)}
                                className={`py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                                  stadium === st.id
                                    ? "bg-slate-700 text-white"
                                    : "text-slate-400 hover:text-white"
                                }`}
                              >
                                {st.label}
                              </button>
                            ))}
                          </div>
                        </div>

                        <div>
                          <span className="block text-xs font-medium text-slate-400 mb-1">
                            En cas d'égalité
                          </span>
                          <div className="grid grid-cols-2 gap-1 p-1 bg-slate-900 rounded-lg">
                            <button
                              type="button"
                              onClick={() => setTieBreaker("penalties")}
                              className={`py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                                tieBreaker === "penalties"
                                  ? "bg-slate-700 text-white"
                                  : "text-slate-400 hover:text-white"
                              }`}
                            >
                              Tirs au But
                            </button>
                            <button
                              type="button"
                              onClick={() => setTieBreaker("golden_goal")}
                              className={`py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                                tieBreaker === "golden_goal"
                                  ? "bg-slate-700 text-white"
                                  : "text-slate-400 hover:text-white"
                              }`}
                            >
                              But en Or
                            </button>
                          </div>
                        </div>
                      </div>

                      {setupKind === "ai" && (
                        <div>
                          <span className="block text-xs font-medium text-slate-400 mb-1">
                            Niveau de l'IA
                          </span>
                          <div className="grid grid-cols-3 gap-1 p-1 bg-slate-900 rounded-lg">
                            {(
                              [
                                { id: "amateur", label: "Amateur" },
                                { id: "pro", label: "Pro" },
                                { id: "legende", label: "Légende" },
                              ] as const
                            ).map((lvl) => (
                              <button
                                key={lvl.id}
                                type="button"
                                onClick={() => setDifficulty(lvl.id)}
                                className={`py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                                  difficulty === lvl.id
                                    ? "bg-slate-700 text-white"
                                    : "text-slate-400 hover:text-white"
                                }`}
                              >
                                {lvl.label}
                              </button>
                            ))}
                          </div>
                        </div>
                      )}

                      {/* Maillot colors + toggles */}
                      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                        <div className="flex items-center gap-3">
                          <div className="flex items-center gap-1.5">
                            {BLUE_SWATCHES.map((c) => (
                              <button
                                key={c}
                                type="button"
                                aria-label={`Couleur Équipe A ${c}`}
                                onClick={() => setBlueColor(c)}
                                className={`w-4 h-4 rounded-full border cursor-pointer ${
                                  blueColor === c ? "border-white scale-115" : "border-white/20"
                                }`}
                                style={{ backgroundColor: c }}
                              />
                            ))}
                          </div>
                          <span className="text-slate-600 text-xs">vs</span>
                          <div className="flex items-center gap-1.5">
                            {RED_SWATCHES.map((c) => (
                              <button
                                key={c}
                                type="button"
                                aria-label={`Couleur Équipe B ${c}`}
                                onClick={() => setRedColor(c)}
                                className={`w-4 h-4 rounded-full border cursor-pointer ${
                                  redColor === c ? "border-white scale-115" : "border-white/20"
                                }`}
                                style={{ backgroundColor: c }}
                              />
                            ))}
                          </div>
                        </div>

                        <div className="flex items-center gap-4">
                          <label className="inline-flex items-center gap-1.5 text-xs text-slate-300 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={withGoalies}
                              onChange={(e) => setWithGoalies(e.target.checked)}
                              className="w-4 h-4 rounded accent-emerald-500"
                            />
                            <span>Gardiens</span>
                          </label>

                          <label className="inline-flex items-center gap-1.5 text-xs text-slate-300 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={powerUpsEnabled}
                              onChange={(e) => setPowerUpsEnabled(e.target.checked)}
                              className="w-4 h-4 rounded accent-emerald-500"
                            />
                            <span>Bonus</span>
                          </label>

                          {setupKind === "online" && (
                            <label className="inline-flex items-center gap-1.5 text-xs text-slate-300 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={isPublic}
                                onChange={(e) => setIsPublic(e.target.checked)}
                                className="w-4 h-4 rounded accent-emerald-500"
                              />
                              <span>Public</span>
                            </label>
                          )}
                        </div>
                      </div>

                      <button
                        type="submit"
                        className="w-full py-3 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-sm transition-colors cursor-pointer"
                      >
                        {setupKind === "online"
                          ? "Ouvrir le salon multijoueur"
                          : setupKind === "ai"
                          ? "Lancer le match contre l'IA"
                          : "Lancer le duel local (2 joueurs)"}
                      </button>
                    </form>

                    <form
                      onSubmit={handleQuickJoin}
                      className="pt-3.5 border-t border-white/10 flex items-center gap-2"
                    >
                      <input
                        type="text"
                        value={joinCode}
                        onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                        maxLength={6}
                        placeholder="Code salon (ex. K7P2)"
                        className="flex-1 min-w-0 bg-slate-900 border border-white/10 rounded-lg px-3.5 py-2 text-sm font-mono uppercase text-white placeholder:text-slate-500 focus:outline-none focus:border-emerald-500"
                      />
                      <button
                        type="submit"
                        className="px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        Rejoindre
                      </button>
                    </form>
                  </div>
                </div>
              </div>
            </section>

            <section className="max-w-6xl mx-auto px-4 sm:px-6 py-10">
              <div className="flex items-center justify-between gap-4 mb-5">
                <div>
                  <h2 className="font-display text-3xl font-bold text-white">
                    Salons publics en direct
                  </h2>
                  <p className="text-sm text-slate-400 mt-0.5">
                    Rejoignez une partie ouverte en un clic ou actualisez la liste.
                  </p>
                </div>

                <button
                  type="button"
                  onClick={fetchRooms}
                  className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${loadingRooms ? "animate-spin" : ""}`} />
                  <span>Actualiser</span>
                </button>
              </div>

              {publicRooms.length === 0 ? (
                <div className="bg-[#131C26] border border-white/10 rounded-xl p-8 text-center">
                  <p className="text-sm text-slate-300 font-medium">
                    Aucun salon public ouvert pour l'instant.
                  </p>
                  <p className="text-xs text-slate-500 mt-1">
                    Créez votre salon ci-dessus et partagez le code à 4 caractères avec un ami.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                  {publicRooms.map((r) => (
                    <div
                      key={r.code}
                      className="bg-[#131C26] border border-white/10 rounded-xl p-5 flex flex-col justify-between gap-4"
                    >
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <h3 className="font-semibold text-base text-white truncate">
                            {r.name}
                          </h3>
                          <span className="font-mono text-xs font-bold text-emerald-400">
                            {r.code}
                          </span>
                        </div>
                        <p className="text-xs text-slate-400 mt-1.5">
                          {r.mode.toUpperCase()} · {r.withGoalies ? "Gardiens" : "Sans gardien"} ·{" "}
                          {r.powerUpsEnabled ? "Bonus" : "Classique"} ·{" "}
                          {r.playerCount}/{r.maxPlayers} joueurs
                        </p>
                      </div>

                      <button
                        type="button"
                        onClick={() => onJoinRoom(r.code)}
                        className="w-full py-2 rounded-lg bg-slate-800 hover:bg-emerald-500 hover:text-slate-950 text-white text-xs font-semibold transition-colors cursor-pointer"
                      >
                        Rejoindre le salon
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </>
        )}

        {activeTab === "rooms" && (
          <section className="max-w-5xl mx-auto px-4 sm:px-6 py-10 space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h1 className="font-display text-4xl font-extrabold text-white tracking-tight">
                  Salons multijoueurs
                </h1>
                <p className="text-sm text-slate-400 mt-1">
                  Entrez un code d'invitation ou rejoignez un match public.
                </p>
              </div>

              <form onSubmit={handleQuickJoin} className="flex items-center gap-2">
                <input
                  type="text"
                  value={joinCode}
                  onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                  maxLength={6}
                  placeholder="Code salon"
                  className="w-36 bg-[#131C26] border border-white/15 rounded-lg px-3 py-2 text-sm font-mono uppercase text-white placeholder:text-slate-500 focus:outline-none focus:border-emerald-500"
                />
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Rejoindre
                </button>
                <button
                  type="button"
                  onClick={fetchRooms}
                  aria-label="Actualiser la liste"
                  className="p-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer"
                >
                  <RefreshCw className={`w-4 h-4 ${loadingRooms ? "animate-spin" : ""}`} />
                </button>
              </form>
            </div>

            <div className="bg-[#131C26] border border-white/10 rounded-xl divide-y divide-white/5">
              {publicRooms.length === 0 ? (
                <div className="p-12 text-center space-y-2">
                  <Users className="w-8 h-8 text-slate-500 mx-auto" />
                  <p className="text-base font-semibold text-white">
                    Aucun salon public actif
                  </p>
                  <p className="text-sm text-slate-400">
                    Cliquez sur « Créer un salon » en haut à droite pour ouvrir le vôtre.
                  </p>
                </div>
              ) : (
                publicRooms.map((r) => (
                  <div
                    key={r.code}
                    className="px-5 py-4 flex flex-wrap items-center justify-between gap-4"
                  >
                    <div>
                      <div className="flex items-center gap-3">
                        <span className="font-semibold text-white">{r.name}</span>
                        <span className="font-mono text-xs text-emerald-400">
                          {r.code}
                        </span>
                      </div>
                      <p className="text-xs text-slate-400 mt-1">
                        {r.mode.toUpperCase()} · {r.withGoalies ? "Avec gardiens" : "Sans gardien"} ·{" "}
                        {r.playerCount}/{r.maxPlayers} joueurs · Score {r.scoreBlue} - {r.scoreRed}
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() => onJoinRoom(r.code)}
                      className="px-4 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      Rejoindre
                    </button>
                  </div>
                ))
              )}
            </div>
          </section>
        )}

        {activeTab === "quiz" && (
          <QuizView
            playerName={playerName}
            quizRoom={quizRoom}
            clientId={clientId}
            onCreateQuizRoom={onCreateQuizRoom}
            onJoinQuizRoom={onJoinQuizRoom}
            onStartQuizRoom={onStartQuizRoom}
            onAnswerQuizRoom={onAnswerQuizRoom}
            onLeaveQuizRoom={onLeaveQuizRoom}
          />
        )}

        {activeTab === "leaderboard" && <LeaderboardView />}

        {activeTab === "rules" && (
          <section className="max-w-4xl mx-auto px-4 sm:px-6 py-10 space-y-8">
            <div>
              <h1 className="font-display text-4xl font-extrabold text-white tracking-tight">
                Commandes & Règles du terrain
              </h1>
              <p className="text-sm text-slate-400 mt-1">
                Maîtrisez la passe, le tacle glissé, le tir chargé et le changement de joueur pour dominer vos matchs.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="bg-[#131C26] border border-white/10 rounded-xl p-6 space-y-3">
                <h2 className="font-display text-2xl font-bold text-white">
                  Commandes principales
                </h2>
                <ul className="space-y-2.5 text-sm text-slate-300">
                  <li className="flex justify-between gap-4">
                    <span className="text-slate-400">Déplacement</span>
                    <span className="font-mono text-white">ZQSD ou Flèches</span>
                  </li>
                  <li className="flex justify-between gap-4">
                    <span className="text-slate-400">Tir / Tir chargé</span>
                    <span className="font-mono text-amber-400">Espace (maintenir)</span>
                  </li>
                  <li className="flex justify-between gap-4">
                    <span className="text-slate-400">Passe ciblée</span>
                    <span className="font-mono text-white">X (ou A / Q)</span>
                  </li>
                  <li className="flex justify-between gap-4">
                    <span className="text-slate-400">Tacle glissé</span>
                    <span className="font-mono text-white">E (ou C)</span>
                  </li>
                  <li className="flex justify-between gap-4">
                    <span className="text-slate-400">Changer de joueur (2v2/3v3)</span>
                    <span className="font-mono text-white">Tab (ou R)</span>
                  </li>
                  <li className="flex justify-between gap-4">
                    <span className="text-slate-400">Sprint</span>
                    <span className="font-mono text-white">Maj / Shift</span>
                  </li>
                </ul>
              </div>

              <div className="bg-[#131C26] border border-white/10 rounded-xl p-6 space-y-3">
                <h2 className="font-display text-2xl font-bold text-white">
                  Nouveautés & Modes
                </h2>
                <ul className="space-y-2.5 text-sm text-slate-300">
                  <li>
                    <strong className="text-white">Tirs au But interactifs :</strong> en cas d'égalité, visez ou plongez avec Haut / Bas puis validez avec Espace.
                  </li>
                  <li>
                    <strong className="text-white">Bonus Arcade :</strong> ramassez Tir Canon (TIR+), Turbo Éclair (TURBO) ou Gel (GEL) pour ralentir vos adversaires.
                  </li>
                  <li>
                    <strong className="text-white">Ralenti automatique :</strong> chaque but déclenche un ralenti de 2,5 secondes de l'action décisive.
                  </li>
                </ul>
              </div>
            </div>
          </section>
        )}
      </main>

      <footer className="border-t border-white/10 py-5 px-4 sm:px-6 text-center text-xs text-slate-500">
        Stade Duel · Conçu par jboy Ozzy
      </footer>
    </div>
  );
};
