import React, { useState } from "react";
import { Download, Trash2, Copy, Check, Search } from "lucide-react";
import { SavedSession } from "../types";
import {
  buildSrtContent,
  buildTxtContent,
  downloadTextFile,
  formatDuration,
  getLanguageLabel,
} from "../constants/languages";

interface HistoryViewProps {
  sessions: SavedSession[];
  onDeleteSession: (id: string) => void;
}

export const HistoryView: React.FC<HistoryViewProps> = ({
  sessions,
  onDeleteSession,
}) => {
  const [query, setQuery] = useState<string>("");
  const [selectedId, setSelectedId] = useState<string | null>(
    sessions[0]?.id || null
  );
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const filtered = sessions.filter((s) => {
    if (!query.trim()) return true;
    const q = query.toLowerCase();
    return (
      s.title.toLowerCase().includes(q) ||
      s.cues.some(
        (c) =>
          c.original.toLowerCase().includes(q) ||
          c.translated.toLowerCase().includes(q)
      )
    );
  });

  const activeSession =
    filtered.find((s) => s.id === selectedId) || filtered[0] || null;

  const handleCopy = async (session: SavedSession) => {
    await navigator.clipboard.writeText(buildTxtContent(session.cues));
    setCopiedId(session.id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  if (sessions.length === 0) {
    return (
      <div className="bg-white dark:bg-[#131722] rounded-2xl border border-slate-200/80 dark:border-slate-800/80 p-10 text-center space-y-2">
        <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
          Aucune session enregistrée
        </p>
        <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto">
          Sauvegardez vos traductions en direct ou vos sous-titres de fichiers audio pour les retrouver et les exporter à tout moment.
        </p>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
      <section className="lg:col-span-5 bg-white dark:bg-[#131722] rounded-2xl border border-slate-200/80 dark:border-slate-800/80 overflow-hidden">
        <div className="p-3.5 border-b border-slate-100 dark:border-slate-800">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Rechercher une session ou un mot…"
              className="w-full min-h-[44px] pl-9 pr-3 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>
        </div>

        <div className="divide-y divide-slate-100 dark:divide-slate-800/80 max-h-[480px] overflow-y-auto">
          {filtered.map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => setSelectedId(s.id)}
              className={`w-full text-left px-4 py-3.5 transition-colors flex items-start justify-between gap-3 ${
                activeSession?.id === s.id
                  ? "bg-blue-50/70 dark:bg-blue-950/30"
                  : "hover:bg-slate-50 dark:hover:bg-slate-900/50"
              }`}
            >
              <div className="min-w-0 flex-1 space-y-1">
                <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                  {s.title}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                  {getLanguageLabel(s.targetLang)} · {formatDuration(s.durationSec)} ·{" "}
                  {new Date(s.createdAt).toLocaleDateString("fr-FR")}
                </p>
              </div>
            </button>
          ))}
        </div>
      </section>

      <section className="lg:col-span-7 bg-white dark:bg-[#131722] rounded-2xl border border-slate-200/80 dark:border-slate-800/80 overflow-hidden">
        {activeSession ? (
          <>
            <div className="p-4 border-b border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <h3 className="text-sm sm:text-base font-semibold text-slate-900 dark:text-slate-100 truncate">
                  {activeSession.title}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                  {activeSession.cues.length} segments ·{" "}
                  {formatDuration(activeSession.durationSec)}
                </p>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    downloadTextFile(
                      `${activeSession.id}.srt`,
                      buildSrtContent(activeSession.cues, true)
                    )
                  }
                  className="min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-1.5 whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>.SRT</span>
                </button>

                <button
                  type="button"
                  onClick={() => void handleCopy(activeSession)}
                  className="min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-1.5 whitespace-nowrap"
                >
                  {copiedId === activeSession.id ? (
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  <span>Copier</span>
                </button>

                <button
                  type="button"
                  aria-label="Supprimer cette session"
                  onClick={() => onDeleteSession(activeSession.id)}
                  className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-rose-600 hover:border-rose-200"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="p-4 max-h-[440px] overflow-y-auto space-y-3.5">
              {activeSession.cues.map((cue) => (
                <div
                  key={cue.id}
                  className="pb-3 border-b border-slate-100 dark:border-slate-800/60 last:border-none"
                >
                  <span className="text-[11px] font-mono tabular-nums text-slate-400">
                    {formatDuration(cue.startSec)}
                  </span>
                  {cue.original && (
                    <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-0.5">
                      {cue.original}
                    </p>
                  )}
                  <p className="text-sm sm:text-base font-medium text-slate-900 dark:text-slate-100 mt-0.5">
                    {cue.translated || cue.original}
                  </p>
                </div>
              ))}
            </div>
          </>
        ) : null}
      </section>
    </div>
  );
};
