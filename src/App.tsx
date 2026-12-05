import { useEffect, useState } from "react";
import {
  MessagesSquare,
  Mic,
  Film,
  Clock,
  Sun,
  Moon,
  WifiOff,
} from "lucide-react";
import { AppTab, SavedSession } from "./types";
import { DialogueTranslatorView } from "./components/DialogueTranslatorView";
import { LiveTranslatorView } from "./components/LiveTranslatorView";
import { PhotoToVideoView } from "./components/PhotoToVideoView";
import { HistoryView } from "./components/HistoryView";
import { PWAInstallButton } from "./components/PWAInstallButton";
import { useOnlineStatus } from "./hooks/useOnlineStatus";

const STORAGE_SESSIONS_KEY = "ozzylive_sessions_v1";
const STORAGE_THEME_KEY = "ozzylive_theme_v1";

const NAV_ITEMS: Array<{
  id: AppTab;
  label: string;
  mobileLabel: string;
  icon: typeof Mic;
}> = [
  { id: "dialogue", label: "Dialogue", mobileLabel: "Dialogue", icon: MessagesSquare },
  { id: "live", label: "En direct", mobileLabel: "En direct", icon: Mic },
  { id: "video-studio", label: "Photo Vidéo", mobileLabel: "Vidéo", icon: Film },
  { id: "history", label: "Historique", mobileLabel: "Historique", icon: Clock },
];

export default function App() {
  const isOnline = useOnlineStatus();
  const [activeTab, setActiveTab] = useState<AppTab>("dialogue");
  const [isDark, setIsDark] = useState<boolean>(() => {
    try {
      return localStorage.getItem(STORAGE_THEME_KEY) === "dark";
    } catch {
      return false;
    }
  });
  const [sessions, setSessions] = useState<SavedSession[]>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_SESSIONS_KEY);
      return raw ? (JSON.parse(raw) as SavedSession[]) : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    const root = document.documentElement;
    if (isDark) {
      root.classList.add("dark");
    } else {
      root.classList.remove("dark");
    }
    try {
      localStorage.setItem(STORAGE_THEME_KEY, isDark ? "dark" : "light");
    } catch {
      // Ignore storage errors
    }
  }, [isDark]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_SESSIONS_KEY, JSON.stringify(sessions));
    } catch {
      // Ignore storage errors
    }
  }, [sessions]);

  const handleSaveSession = (session: SavedSession) => {
    setSessions((prev) => [session, ...prev]);
  };

  const handleDeleteSession = (id: string) => {
    setSessions((prev) => prev.filter((s) => s.id !== id));
  };

  const pageHeading: Record<AppTab, { title: string; subtitle: string }> = {
    dialogue: {
      title: "Traducteur de vocaux Facebook & Messagerie",
      subtitle:
        "Traduisez un message audio reçu dans votre langue avec sous-titres automatiques, et générez votre réponse vocale traduite pour votre interlocuteur.",
    },
    live: {
      title: "Traduction audio & sous-titres en direct",
      subtitle:
        "Captez la voix en temps réel via microphone, affichez des sous-titres instantanés et écoutez la traduction.",
    },
    "video-studio": {
      title: "Studio Photo vers Vidéo",
      subtitle:
        "Transformez une photo importée en séquence vidéo animée au format 16:9 ou 9:16.",
    },
    history: {
      title: "Historique des sessions",
      subtitle:
        "Retrouvez, copiez et exportez vos traductions et sous-titres au format SRT.",
    },
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F7F8FA] text-slate-900 dark:bg-[#0B0D12] dark:text-slate-100">
      {/* Sticky Top Bar — 3-zone contract on desktop, compact 44px on mobile */}
      <header className="sticky top-0 z-30 bg-white/90 dark:bg-[#0B0D12]/90 backdrop-blur-md border-b border-slate-200/80 dark:border-slate-800/80">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-11 md:h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Single-line Brand Wordmark */}
          <button
            type="button"
            onClick={() => setActiveTab("dialogue")}
            className="text-lg font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap shrink-0 font-display text-left"
          >
            OzzyLive
          </button>

          {/* Zone 2: Desktop Single-line Navigation */}
          <nav
            aria-label="Navigation principale"
            className="hidden md:flex items-center gap-7"
          >
            {NAV_ITEMS.map((item) => {
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`py-2 text-sm font-medium transition-colors whitespace-nowrap shrink-0 border-b-2 ${
                    isActive
                      ? "border-blue-600 text-slate-900 dark:text-white"
                      : "border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Single Header Action */}
          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={() => setIsDark((d) => !d)}
              aria-label={isDark ? "Passer en mode clair" : "Passer en mode sombre"}
              className="min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-2 whitespace-nowrap shrink-0 transition-colors"
            >
              {isDark ? (
                <>
                  <Sun className="w-4 h-4 text-amber-400" />
                  <span className="hidden sm:inline">Clair</span>
                </>
              ) : (
                <>
                  <Moon className="w-4 h-4 text-slate-600" />
                  <span className="hidden sm:inline">Sombre</span>
                </>
              )}
            </button>
          </div>
        </div>
      </header>

      {/* Main Content Container */}
      <main className="flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 pt-5 pb-24 md:py-8 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3 sm:gap-6">
          <div className="max-w-2xl space-y-1">
            <h1 className="text-xl sm:text-2xl lg:text-3xl font-bold tracking-tight text-slate-900 dark:text-white text-balance">
              {pageHeading[activeTab].title}
            </h1>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 leading-relaxed">
              {pageHeading[activeTab].subtitle}
            </p>
          </div>
          <div className="shrink-0">
            <PWAInstallButton />
          </div>
        </div>

        {!isOnline && (
          <div
            role="status"
            className="flex items-start gap-3 rounded-2xl border border-amber-200 dark:border-amber-900/60 bg-amber-50 dark:bg-amber-950/35 px-4 py-3 text-xs sm:text-sm text-amber-900 dark:text-amber-100"
          >
            <WifiOff className="w-4 h-4 shrink-0 mt-0.5 text-amber-700 dark:text-amber-400" />
            <p className="leading-relaxed">
              <strong>Mode hors-ligne actif :</strong> vos vocaux enregistrés, l&apos;historique, les exports (.WAV / .SRT), la mémoire de traduction, le guide de phrases et la voix de l&apos;appareil continuent de fonctionner sans connexion internet.
            </p>
          </div>
        )}

        {activeTab === "dialogue" && (
          <DialogueTranslatorView onSaveSession={handleSaveSession} />
        )}
        {activeTab === "live" && (
          <LiveTranslatorView onSaveSession={handleSaveSession} />
        )}
        {activeTab === "video-studio" && <PhotoToVideoView />}
        {activeTab === "history" && (
          <HistoryView
            sessions={sessions}
            onDeleteSession={handleDeleteSession}
          />
        )}
      </main>

      {/* Quiet Desktop Footer */}
      <footer className="hidden md:block border-t border-slate-200/80 dark:border-slate-800/80 py-5">
        <div className="max-w-7xl mx-auto px-6 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
          <span>OzzyLive · jboy Ozzy</span>
          <span>Traduction vocale · Sous-titrage automatique · Animation vidéo</span>
        </div>
      </footer>

      {/* Mobile Fixed Bottom Thumb Navigation (56px height) */}
      <nav
        aria-label="Navigation mobile"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 dark:bg-[#131722]/95 backdrop-blur-md border-t border-slate-200/80 dark:border-slate-800/80 pb-safe"
      >
        <div className="grid grid-cols-4 h-14 items-center">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`h-full flex flex-col items-center justify-center gap-0.5 transition-colors ${
                  isActive
                    ? "text-blue-600 dark:text-blue-400"
                    : "text-slate-500 dark:text-slate-400"
                }`}
              >
                <Icon className="w-5 h-5" />
                <span className="text-[10px] font-medium tracking-tight whitespace-nowrap">
                  {item.mobileLabel}
                </span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
