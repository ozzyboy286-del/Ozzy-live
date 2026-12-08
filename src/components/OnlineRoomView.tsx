import React, { useState } from "react";
import { Check, Copy, LogOut, Play, Send, Users } from "lucide-react";
import type {
  ChatEntry,
  MatchAppearance,
  MatchMode,
  RoomMember,
  StadiumTheme,
  Team,
  TieBreakerMode,
} from "../game/types.ts";

export interface RoomSnapshot {
  code: string;
  name: string;
  mode: MatchMode;
  withGoalies: boolean;
  powerUpsEnabled: boolean;
  tieBreaker: TieBreakerMode;
  appearance: MatchAppearance;
  durationSec: number;
  isPublic: boolean;
  members: RoomMember[];
  chat: ChatEntry[];
}

interface OnlineRoomViewProps {
  room: RoomSnapshot;
  clientId: string;
  pingMs: number | null;
  errorMessage: string | null;
  onSwitchTeam: (team: Team | "spectator") => void;
  onUpdateSettings: (settings: {
    mode?: MatchMode;
    withGoalies?: boolean;
    powerUpsEnabled?: boolean;
    tieBreaker?: TieBreakerMode;
    appearance?: Partial<MatchAppearance>;
    durationSec?: number;
  }) => void;
  onStartMatch: (fillBots: boolean) => void;
  onSendChat: (text: string, isReaction?: boolean) => void;
  onLeaveRoom: () => void;
}

const BLUE_SWATCHES = ["#2563EB", "#0284C7", "#059669", "#7C3AED"];
const RED_SWATCHES = ["#E11D48", "#EA580C", "#D97706", "#334155"];

export const OnlineRoomView: React.FC<OnlineRoomViewProps> = ({
  room,
  clientId,
  pingMs,
  errorMessage,
  onSwitchTeam,
  onUpdateSettings,
  onStartMatch,
  onSendChat,
  onLeaveRoom,
}) => {
  const [copied, setCopied] = useState(false);
  const [fillBots, setFillBots] = useState(true);
  const [chatText, setChatText] = useState("");

  const me = room.members.find((m) => m.id === clientId);
  const isHost = Boolean(me?.isHost);

  const maxPerTeam = room.mode === "3v3" ? 3 : room.mode === "2v2" ? 2 : 1;
  const blueMembers = room.members.filter((m) => m.team === "blue");
  const redMembers = room.members.filter((m) => m.team === "red");
  const spectators = room.members.filter((m) => m.team === "spectator");

  const copyInviteLink = async () => {
    const url = `${window.location.origin}/?room=${room.code}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  const submitChat = (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatText.trim()) return;
    onSendChat(chatText.trim(), false);
    setChatText("");
  };

  return (
    <div className="min-h-screen bg-[#0B1118] text-slate-100">
      <header className="border-b border-white/10 bg-[#0F1722]">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-4 flex items-center justify-between gap-6">
          <div className="flex items-center gap-4 min-w-0">
            <span className="font-display text-2xl font-extrabold text-white whitespace-nowrap">
              Stade Duel
            </span>
            <span className="text-slate-600 hidden sm:inline">·</span>
            <span className="text-sm font-medium text-slate-300 truncate hidden sm:inline">
              {room.name}
            </span>
          </div>

          <div className="flex items-center gap-4 shrink-0">
            <div className="text-xs font-mono tabular-nums text-emerald-400 whitespace-nowrap">
              Code : <span className="text-white font-bold text-sm">{room.code}</span>
              {pingMs !== null && <span className="text-slate-400"> · {pingMs} ms</span>}
            </div>

            <button
              type="button"
              onClick={copyInviteLink}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copied ? "Lien copié" : "Inviter"}</span>
            </button>

            <button
              type="button"
              onClick={onLeaveRoom}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg bg-slate-800 hover:bg-rose-600/20 hover:text-rose-300 text-slate-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Quitter</span>
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-4 sm:px-6 py-8">
        {errorMessage && (
          <div className="mb-6 px-4 py-3 rounded-lg bg-rose-500/15 border border-rose-500/30 text-rose-200 text-sm">
            {errorMessage}
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Left: Teams & Settings */}
          <div className="lg:col-span-8 space-y-6">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {/* Blue Team */}
              <section className="bg-[#131C26] border border-white/10 rounded-xl p-5">
                <div className="flex items-center justify-between mb-4">
                  <div>
                    <h2 className="font-display text-2xl font-bold text-blue-400">
                      Équipe Bleue
                    </h2>
                    <p className="text-xs text-slate-400 mt-0.5">
                      {blueMembers.length} / {maxPerTeam} joueurs
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onSwitchTeam("blue")}
                    disabled={me?.team === "blue"}
                    className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-blue-600/20 hover:bg-blue-600/35 text-blue-300 disabled:opacity-40 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {me?.team === "blue" ? "Votre équipe" : "Rejoindre"}
                  </button>
                </div>

                <div className="space-y-2">
                  {blueMembers.length === 0 ? (
                    <p className="text-sm text-slate-500 py-4">Place libre</p>
                  ) : (
                    blueMembers.map((m) => (
                      <div
                        key={m.id}
                        className="flex items-center justify-between px-3 py-2.5 rounded-lg bg-slate-900/70"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span className="font-mono text-xs font-bold text-blue-400 tabular-nums">
                            #{m.number}
                          </span>
                          <span className="text-sm font-medium text-white truncate">
                            {m.name}
                          </span>
                        </div>
                        <span className="text-xs text-slate-400 whitespace-nowrap">
                          {m.isHost ? "Hôte" : "Prêt"}
                        </span>
                      </div>
                    ))
                  )}
                </div>
              </section>

              {/* Red Team */}
              <section className="bg-[#131C26] border border-white/10 rounded-xl p-5">
                <div className="flex items-center justify-between mb-4">
                  <div>
                    <h2 className="font-display text-2xl font-bold text-rose-400">
                      Équipe Rouge
                    </h2>
                    <p className="text-xs text-slate-400 mt-0.5">
                      {redMembers.length} / {maxPerTeam} joueurs
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onSwitchTeam("red")}
                    disabled={me?.team === "red"}
                    className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-rose-600/20 hover:bg-rose-600/35 text-rose-300 disabled:opacity-40 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {me?.team === "red" ? "Votre équipe" : "Rejoindre"}
                  </button>
                </div>

                <div className="space-y-2">
                  {redMembers.length === 0 ? (
                    <p className="text-sm text-slate-500 py-4">Place libre</p>
                  ) : (
                    redMembers.map((m) => (
                      <div
                        key={m.id}
                        className="flex items-center justify-between px-3 py-2.5 rounded-lg bg-slate-900/70"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span className="font-mono text-xs font-bold text-rose-400 tabular-nums">
                            #{m.number}
                          </span>
                          <span className="text-sm font-medium text-white truncate">
                            {m.name}
                          </span>
                        </div>
                        <span className="text-xs text-slate-400 whitespace-nowrap">
                          {m.isHost ? "Hôte" : "Prêt"}
                        </span>
                      </div>
                    ))
                  )}
                </div>
              </section>
            </div>

            <div className="flex items-center justify-between px-4 py-3 rounded-xl bg-[#131C26] border border-white/10 text-xs text-slate-400">
              <div className="flex items-center gap-2">
                <Users className="w-4 h-4 text-slate-400" />
                <span>
                  Spectateurs :{" "}
                  {spectators.length === 0
                    ? "aucun"
                    : spectators.map((s) => s.name).join(", ")}
                </span>
              </div>
              {me?.team !== "spectator" && (
                <button
                  type="button"
                  onClick={() => onSwitchTeam("spectator")}
                  className="text-slate-300 hover:text-white underline cursor-pointer whitespace-nowrap"
                >
                  Passer spectateur
                </button>
              )}
            </div>

            {/* Match Rules & Customization */}
            <section className="bg-[#131C26] border border-white/10 rounded-xl p-5 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h3 className="text-base font-semibold text-white">
                    Paramètres & Stade
                  </h3>
                  <p className="text-xs text-slate-400 mt-0.5">
                    {room.mode.toUpperCase()} · {room.withGoalies ? "Avec gardiens" : "Sans gardien"} ·{" "}
                    {room.powerUpsEnabled ? "Bonus Arcade" : "Mode Classique"} ·{" "}
                    {room.tieBreaker === "penalties" ? "Tirs au But" : "But en Or"}
                  </p>
                </div>

                {isHost && (
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="flex items-center gap-1 p-1 bg-slate-900 rounded-lg">
                      {(["1v1", "2v2", "3v3"] as MatchMode[]).map((m) => (
                        <button
                          key={m}
                          type="button"
                          onClick={() => onUpdateSettings({ mode: m })}
                          className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                            room.mode === m
                              ? "bg-slate-700 text-white"
                              : "text-slate-400 hover:text-white"
                          }`}
                        >
                          {m.toUpperCase()}
                        </button>
                      ))}
                    </div>

                    <div className="flex items-center gap-1 p-1 bg-slate-900 rounded-lg">
                      {[90, 120, 180].map((d) => (
                        <button
                          key={d}
                          type="button"
                          onClick={() => onUpdateSettings({ durationSec: d })}
                          className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                            room.durationSec === d
                              ? "bg-slate-700 text-white"
                              : "text-slate-400 hover:text-white"
                          }`}
                        >
                          {d === 90 ? "1m30" : d === 120 ? "2 min" : "3 min"}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {isHost && (
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-3 border-t border-white/10">
                  <div>
                    <span className="block text-xs text-slate-400 mb-1.5">Terrain</span>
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
                          onClick={() =>
                            onUpdateSettings({ appearance: { stadium: st.id } })
                          }
                          className={`py-1.5 text-xs font-semibold rounded-md cursor-pointer ${
                            room.appearance.stadium === st.id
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
                    <span className="block text-xs text-slate-400 mb-1.5">
                      Égalité
                    </span>
                    <div className="grid grid-cols-2 gap-1 p-1 bg-slate-900 rounded-lg">
                      <button
                        type="button"
                        onClick={() => onUpdateSettings({ tieBreaker: "penalties" })}
                        className={`py-1.5 text-xs font-semibold rounded-md cursor-pointer ${
                          room.tieBreaker === "penalties"
                            ? "bg-slate-700 text-white"
                            : "text-slate-400 hover:text-white"
                        }`}
                      >
                        Tirs au But
                      </button>
                      <button
                        type="button"
                        onClick={() => onUpdateSettings({ tieBreaker: "golden_goal" })}
                        className={`py-1.5 text-xs font-semibold rounded-md cursor-pointer ${
                          room.tieBreaker === "golden_goal"
                            ? "bg-slate-700 text-white"
                            : "text-slate-400 hover:text-white"
                        }`}
                      >
                        But en Or
                      </button>
                    </div>
                  </div>

                  <div className="flex flex-col justify-between gap-2">
                    <span className="block text-xs text-slate-400">Options & Maillots</span>
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-1.5">
                        {BLUE_SWATCHES.map((c) => (
                          <button
                            key={c}
                            type="button"
                            aria-label={`Maillot Bleu ${c}`}
                            onClick={() => onUpdateSettings({ appearance: { blueColor: c } })}
                            className={`w-5 h-5 rounded-full border cursor-pointer ${
                              room.appearance.blueColor === c
                                ? "border-white scale-110"
                                : "border-white/20"
                            }`}
                            style={{ backgroundColor: c }}
                          />
                        ))}
                      </div>
                      <div className="flex items-center gap-1.5">
                        {RED_SWATCHES.map((c) => (
                          <button
                            key={c}
                            type="button"
                            aria-label={`Maillot Rouge ${c}`}
                            onClick={() => onUpdateSettings({ appearance: { redColor: c } })}
                            className={`w-5 h-5 rounded-full border cursor-pointer ${
                              room.appearance.redColor === c
                                ? "border-white scale-110"
                                : "border-white/20"
                            }`}
                            style={{ backgroundColor: c }}
                          />
                        ))}
                      </div>
                    </div>
                  </div>

                  <div className="md:col-span-3 flex flex-wrap items-center gap-5 pt-1">
                    <label className="inline-flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={room.withGoalies}
                        onChange={(e) => onUpdateSettings({ withGoalies: e.target.checked })}
                        className="w-4 h-4 rounded accent-emerald-500"
                      />
                      <span>Gardiens automatiques</span>
                    </label>

                    <label className="inline-flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={room.powerUpsEnabled}
                        onChange={(e) =>
                          onUpdateSettings({ powerUpsEnabled: e.target.checked })
                        }
                        className="w-4 h-4 rounded accent-emerald-500"
                      />
                      <span>Bonus Arcade sur le terrain</span>
                    </label>
                  </div>
                </div>
              )}

              <div className="pt-4 border-t border-white/10 flex flex-wrap items-center justify-between gap-4">
                {isHost ? (
                  <>
                    <label className="inline-flex items-center gap-2.5 text-sm text-slate-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={fillBots}
                        onChange={(e) => setFillBots(e.target.checked)}
                        className="w-4 h-4 rounded accent-emerald-500"
                      />
                      <span>Compléter les places vides avec des bots IA</span>
                    </label>

                    <button
                      type="button"
                      onClick={() => onStartMatch(fillBots)}
                      className="inline-flex items-center gap-2 px-6 py-3 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Play className="w-4 h-4 fill-current" />
                      <span>Lancer le match</span>
                    </button>
                  </>
                ) : (
                  <p className="text-sm text-slate-400">
                    En attente que l'hôte lance le coup d'envoi…
                  </p>
                )}
              </div>
            </section>
          </div>

          {/* Right: Live Room Chat */}
          <aside className="lg:col-span-4 bg-[#131C26] border border-white/10 rounded-xl p-5 flex flex-col h-[480px]">
            <h3 className="text-base font-semibold text-white mb-3">
              Discussion du salon
            </h3>

            <div className="flex-1 overflow-y-auto space-y-2.5 pr-1 mb-3">
              {room.chat.length === 0 ? (
                <p className="text-xs text-slate-500 py-8 text-center">
                  Partagez le code <span className="font-mono text-slate-300">{room.code}</span> à un ami ou lancez le match avec des bots.
                </p>
              ) : (
                room.chat.map((c) => (
                  <div key={c.id} className="text-xs leading-relaxed">
                    <span
                      className={
                        c.senderTeam === "blue"
                          ? "font-semibold text-blue-400"
                          : c.senderTeam === "red"
                          ? "font-semibold text-rose-400"
                          : "font-semibold text-slate-300"
                      }
                    >
                      {c.senderName}
                    </span>
                    <span className="text-slate-500 mx-1.5">:</span>
                    <span className="text-slate-200">{c.text}</span>
                  </div>
                ))
              )}
            </div>

            <div className="flex items-center gap-1.5 mb-2.5 flex-wrap">
              {["Prêt !", "Bonne chance !", "3v3 ?", "Rematch !"].map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => onSendChat(q, true)}
                  className="px-2.5 py-1 rounded bg-slate-900 hover:bg-slate-800 text-xs text-slate-300 transition-colors whitespace-nowrap cursor-pointer"
                >
                  {q}
                </button>
              ))}
            </div>

            <form onSubmit={submitChat} className="flex items-center gap-2">
              <input
                type="text"
                value={chatText}
                onChange={(e) => setChatText(e.target.value)}
                placeholder="Écrire un message…"
                maxLength={120}
                className="flex-1 min-w-0 bg-slate-900 border border-white/10 rounded-lg px-3 py-2 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-emerald-500"
              />
              <button
                type="submit"
                aria-label="Envoyer"
                className="p-2.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 transition-colors shrink-0 cursor-pointer"
              >
                <Send className="w-4 h-4" />
              </button>
            </form>
          </aside>
        </div>
      </main>
    </div>
  );
};
