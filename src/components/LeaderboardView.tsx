import React, { useEffect, useState } from "react";
import { RefreshCw, Trophy } from "lucide-react";
import type { LeaderboardEntry } from "../game/types.ts";

export const LeaderboardView: React.FC = () => {
  const [entries, setEntries] = useState<LeaderboardEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchLeaderboard = async () => {
    setLoading(true);
    setError(null);
    try {
      const resp = await fetch("/api/leaderboard");
      if (!resp.ok) throw new Error("Impossible de charger le classement.");
      const data = (await resp.json()) as { entries?: LeaderboardEntry[] };
      setEntries(Array.isArray(data.entries) ? data.entries : []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erreur réseau.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void fetchLeaderboard();
  }, []);

  return (
    <section className="max-w-5xl mx-auto px-4 sm:px-6 py-10">
      <div className="flex items-center justify-between gap-4 mb-6">
        <div>
          <h1 className="font-display text-4xl font-extrabold text-white tracking-tight">
            Classement en ligne
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Statistiques enregistrées à l'issue des matchs multijoueurs terminés.
          </p>
        </div>

        <button
          type="button"
          onClick={fetchLeaderboard}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
          <span>Actualiser</span>
        </button>
      </div>

      {error && (
        <div className="px-4 py-3 rounded-lg bg-rose-500/15 border border-rose-500/30 text-sm text-rose-200 mb-6">
          {error}
        </div>
      )}

      <div className="bg-[#131C26] border border-white/10 rounded-xl overflow-hidden">
        {loading && entries.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-400">
            Chargement du classement…
          </div>
        ) : entries.length === 0 ? (
          <div className="p-12 text-center space-y-2">
            <Trophy className="w-8 h-8 text-amber-400 mx-auto" />
            <p className="text-base font-semibold text-white">
              Aucun match classé pour le moment
            </p>
            <p className="text-sm text-slate-400">
              Terminez un match multijoueur en ligne pour apparaître dans le tableau d'honneur.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-white/10 text-xs font-semibold text-slate-400">
                  <th className="py-3.5 px-5">Rang</th>
                  <th className="py-3.5 px-5">Joueur</th>
                  <th className="py-3.5 px-5 text-right">Matchs</th>
                  <th className="py-3.5 px-5 text-right">Victoires</th>
                  <th className="py-3.5 px-5 text-right">Buts</th>
                  <th className="py-3.5 px-5 text-right">Ratio</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5 text-sm">
                {entries.map((entry, idx) => {
                  const winRate =
                    entry.matches > 0
                      ? Math.round((entry.wins / entry.matches) * 100)
                      : 0;
                  return (
                    <tr key={entry.name} className="hover:bg-white/[0.02]">
                      <td className="py-3.5 px-5 font-mono tabular-nums text-slate-300">
                        {idx + 1}
                      </td>
                      <td className="py-3.5 px-5 font-semibold text-white">
                        {entry.name}
                      </td>
                      <td className="py-3.5 px-5 text-right font-mono tabular-nums text-slate-300">
                        {entry.matches}
                      </td>
                      <td className="py-3.5 px-5 text-right font-mono tabular-nums text-emerald-400 font-semibold">
                        {entry.wins}
                      </td>
                      <td className="py-3.5 px-5 text-right font-mono tabular-nums text-slate-200">
                        {entry.goals}
                      </td>
                      <td className="py-3.5 px-5 text-right font-mono tabular-nums text-slate-400">
                        {winRate}%
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );
};
