import React, { useState } from "react";
import { Download, Smartphone, X } from "lucide-react";
import { usePWAInstall } from "../hooks/usePWAInstall";

export const PWAInstallButton: React.FC = () => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  const handleClick = async () => {
    if (isInstallable) {
      const ok = await install();
      if (ok) return;
    }
    setShowGuide(true);
  };

  return (
    <>
      <button
        type="button"
        onClick={() => void handleClick()}
        className="min-h-[44px] px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs sm:text-sm font-semibold flex items-center gap-2 transition-colors whitespace-nowrap shrink-0"
      >
        <Download className="w-4 h-4 shrink-0" />
        <span>Télécharger l'app</span>
      </button>

      {showGuide && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Installer OzzyLive"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-sm p-4"
        >
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-[#131722] border border-slate-200 dark:border-slate-800 p-6 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <Smartphone className="w-5 h-5 text-blue-600 shrink-0" />
                <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                  Installer OzzyLive sur votre appareil
                </h3>
              </div>
              <button
                type="button"
                aria-label="Fermer"
                onClick={() => setShowGuide(false)}
                className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {isIOS ? (
              <ol className="text-sm text-slate-600 dark:text-slate-300 space-y-2 list-decimal list-inside leading-relaxed">
                <li>
                  Appuyez sur le bouton <strong>Partager</strong> dans la barre de Safari.
                </li>
                <li>
                  Faites défiler et choisissez{" "}
                  <strong>Sur l&apos;écran d&apos;accueil</strong>.
                </li>
                <li>
                  Appuyez sur <strong>Ajouter</strong> pour lancer OzzyLive comme une application native, utilisable hors-ligne.
                </li>
              </ol>
            ) : (
              <div className="space-y-2.5 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                <p>
                  Sur Android (Chrome) ou ordinateur (Chrome / Edge), ouvrez le menu du navigateur (<strong>⋮</strong>) puis cliquez sur{" "}
                  <strong>Installer l&apos;application</strong> ou{" "}
                  <strong>Ajouter à l&apos;écran d&apos;accueil</strong>.
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Une fois installée, l&apos;application met en cache son interface, vos audios traduits et le traducteur hors-ligne pour fonctionner sans connexion internet.
                </p>
              </div>
            )}

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="w-full min-h-[44px] rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-sm font-medium hover:opacity-90"
            >
              Compris
            </button>
          </div>
        </div>
      )}
    </>
  );
};
