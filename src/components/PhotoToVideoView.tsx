import React, { useRef, useState } from "react";
import {
  ImagePlus,
  Film,
  Download,
  Loader2,
  AlertCircle,
  RectangleHorizontal,
  RectangleVertical,
} from "lucide-react";
import { GeneratedVideoItem } from "../types";

const SAMPLE_PHOTOS = [
  {
    id: "cafe",
    label: "Terrasse à Paris",
    ratio: "16:9" as const,
    src: "/src/assets/images/sample_cafe_terrace_1796396460995.jpg",
    defaultPrompt:
      "Douce vapeur s'élevant de la tasse d'espresso, lumière dorée qui scintille et léger mouvement de caméra vers l'avant.",
  },
  {
    id: "train",
    label: "Train alpin",
    ratio: "9:16" as const,
    src: "/src/assets/images/sample_mountain_train_1796396462001.jpg",
    defaultPrompt:
      "Le train rouge traverse lentement le viaduc tandis que la brume glisse dans la vallée alpine.",
  },
];

const PROMPT_PRESETS = [
  "Mouvement cinématique fluide vers l'avant avec brise légère",
  "Effet parallaxe lent et lumière naturelle animée",
  "Panoramique horizontal doux mettant en valeur la profondeur",
];

export const PhotoToVideoView: React.FC = () => {
  const [imagePreviewUrl, setImagePreviewUrl] = useState<string>(SAMPLE_PHOTOS[0].src);
  const [imageBase64, setImageBase64] = useState<string>("");
  const [imageMimeType, setImageMimeType] = useState<string>("image/jpeg");
  const [aspectRatio, setAspectRatio] = useState<"16:9" | "9:16">("16:9");
  const [duration, setDuration] = useState<string>("6s");
  const [prompt, setPrompt] = useState<string>(SAMPLE_PHOTOS[0].defaultPrompt);

  const [isGenerating, setIsGenerating] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [videos, setVideos] = useState<GeneratedVideoItem[]>([]);
  const [activeVideo, setActiveVideo] = useState<GeneratedVideoItem | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const loadSampleAsBase64 = async (url: string): Promise<{ base64: string; mime: string }> => {
    const resp = await fetch(url);
    const blob = await resp.blob();
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => {
        const res = typeof reader.result === "string" ? reader.result : "";
        const base64 = res.split(",")[1] || "";
        resolve({ base64, mime: blob.type || "image/jpeg" });
      };
      reader.onerror = () => reject(new Error("Impossible de lire l'image."));
      reader.readAsDataURL(blob);
    });
  };

  const handleSelectUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg(null);

    const previewUrl = URL.createObjectURL(file);
    setImagePreviewUrl(previewUrl);
    setImageMimeType(file.type || "image/jpeg");

    const reader = new FileReader();
    reader.onloadend = () => {
      const res = typeof reader.result === "string" ? reader.result : "";
      setImageBase64(res.split(",")[1] || "");
    };
    reader.readAsDataURL(file);
  };

  const handleSelectSample = (sample: (typeof SAMPLE_PHOTOS)[number]) => {
    setErrorMsg(null);
    setImagePreviewUrl(sample.src);
    setImageBase64(""); // Will load lazily from sample.src on submit
    setImageMimeType("image/jpeg");
    setAspectRatio(sample.ratio);
    setPrompt(sample.defaultPrompt);
  };

  const handleGenerateVideo = async () => {
    setErrorMsg(null);
    setIsGenerating(true);

    try {
      let finalBase64 = imageBase64;
      let finalMime = imageMimeType;

      if (!finalBase64 && imagePreviewUrl) {
        const loaded = await loadSampleAsBase64(imagePreviewUrl);
        finalBase64 = loaded.base64;
        finalMime = loaded.mime;
      }

      if (!finalBase64) {
        setErrorMsg("Veuillez importer ou sélectionner une photo.");
        setIsGenerating(false);
        return;
      }

      const resp = await fetch("/api/animate-video", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          imageBase64: finalBase64,
          mimeType: finalMime,
          prompt,
          aspectRatio,
          duration,
        }),
      });

      const data = (await resp.json()) as {
        videoBase64?: string;
        videoUri?: string;
        mimeType?: string;
        aspectRatio?: "16:9" | "9:16";
        error?: string;
      };

      if (!resp.ok) {
        setErrorMsg(data.error || "Erreur lors de la génération vidéo.");
        return;
      }

      const videoSrc = data.videoBase64
        ? `data:${data.mimeType || "video/mp4"};base64,${data.videoBase64}`
        : data.videoUri || "";

      if (!videoSrc) {
        setErrorMsg("Vidéo générée introuvable dans la réponse.");
        return;
      }

      const newItem: GeneratedVideoItem = {
        id: `${Date.now()}`,
        createdAt: Date.now(),
        aspectRatio: data.aspectRatio || aspectRatio,
        prompt,
        videoSrc,
        thumbnailSrc: imagePreviewUrl,
      };

      setVideos((prev) => [newItem, ...prev]);
      setActiveVideo(newItem);
    } catch {
      setErrorMsg("Erreur réseau ou délai expiré lors de l'animation vidéo.");
    } finally {
      setIsGenerating(false);
    }
  };

  return (
    <div className="space-y-5">
      {errorMsg && (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-2xl border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/40 px-4 py-3 text-sm text-rose-800 dark:text-rose-200"
        >
          <AlertCircle className="w-5 h-5 shrink-0 mt-0.5 text-rose-600 dark:text-rose-400" />
          <div className="flex-1">{errorMsg}</div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left: Upload Photo + Ratio 16:9 / 9:16 + Prompt */}
        <section className="lg:col-span-5 bg-white dark:bg-[#131722] rounded-2xl border border-slate-200/80 dark:border-slate-800/80 p-5 space-y-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Animer une photo en vidéo
            </h2>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1">
              Importez une image et générez une vidéo animée en format paysage 16:9 ou portrait 9:16.
            </p>
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            onChange={handleSelectUpload}
            className="hidden"
          />

          {/* Image Upload & Preview */}
          <div className="space-y-2.5">
            <div className="relative rounded-xl overflow-hidden bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 h-48 flex items-center justify-center">
              {imagePreviewUrl ? (
                <img
                  src={imagePreviewUrl}
                  alt="Photo sélectionnée pour l'animation"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              ) : (
                <span className="text-xs text-slate-400">Aucune image sélectionnée</span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs sm:text-sm font-medium text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-2 whitespace-nowrap"
              >
                <ImagePlus className="w-4 h-4 shrink-0" />
                <span>Importer une photo</span>
              </button>

              {SAMPLE_PHOTOS.map((sample) => (
                <button
                  key={sample.id}
                  type="button"
                  onClick={() => handleSelectSample(sample)}
                  className={`min-h-[44px] px-3 py-2 rounded-xl text-xs font-medium border transition-colors whitespace-nowrap ${
                    imagePreviewUrl === sample.src
                      ? "border-blue-600 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300"
                      : "border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
                  }`}
                >
                  {sample.label}
                </button>
              ))}
            </div>
          </div>

          {/* Strict 16:9 / 9:16 Aspect Ratio Selector */}
          <div className="space-y-2">
            <span className="block text-xs font-medium text-slate-500 dark:text-slate-400">
              Format de la vidéo
            </span>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setAspectRatio("16:9")}
                aria-pressed={aspectRatio === "16:9"}
                className={`min-h-[48px] px-3.5 py-2 rounded-xl border text-xs sm:text-sm font-medium flex items-center justify-center gap-2 transition-colors whitespace-nowrap ${
                  aspectRatio === "16:9"
                    ? "border-blue-600 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300"
                    : "border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                }`}
              >
                <RectangleHorizontal className="w-4 h-4 shrink-0" />
                <span>16:9 Paysage</span>
              </button>

              <button
                type="button"
                onClick={() => setAspectRatio("9:16")}
                aria-pressed={aspectRatio === "9:16"}
                className={`min-h-[48px] px-3.5 py-2 rounded-xl border text-xs sm:text-sm font-medium flex items-center justify-center gap-2 transition-colors whitespace-nowrap ${
                  aspectRatio === "9:16"
                    ? "border-blue-600 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300"
                    : "border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                }`}
              >
                <RectangleVertical className="w-4 h-4 shrink-0" />
                <span>9:16 Portrait</span>
              </button>
            </div>
          </div>

          {/* Duration Selector */}
          <div className="space-y-2">
            <span className="block text-xs font-medium text-slate-500 dark:text-slate-400">
              Durée
            </span>
            <div className="grid grid-cols-4 gap-1.5 p-1 bg-slate-100 dark:bg-slate-800/80 rounded-xl">
              {["4s", "6s", "8s", "10s"].map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => setDuration(d)}
                  className={`min-h-[38px] rounded-lg text-xs font-semibold transition-colors ${
                    duration === d
                      ? "bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm"
                      : "text-slate-600 dark:text-slate-400"
                  }`}
                >
                  {d}
                </button>
              ))}
            </div>
          </div>

          {/* Motion Prompt */}
          <div className="space-y-2">
            <label className="block">
              <span className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">
                Description du mouvement
              </span>
              <textarea
                rows={3}
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                placeholder="Décrivez comment animer votre photo…"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600 resize-none"
              />
            </label>
            <div className="flex flex-wrap gap-1.5">
              {PROMPT_PRESETS.map((preset, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => setPrompt(preset)}
                  className="text-[11px] px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white transition-colors text-left"
                >
                  {preset}
                </button>
              ))}
            </div>
          </div>

          <button
            type="button"
            disabled={isGenerating}
            onClick={() => void handleGenerateVideo()}
            className="w-full min-h-[48px] px-5 py-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold flex items-center justify-center gap-2 disabled:opacity-50 transition-colors whitespace-nowrap"
          >
            {isGenerating ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Génération de la vidéo…</span>
              </>
            ) : (
              <>
                <Film className="w-4 h-4" />
                <span>Animer en vidéo ({aspectRatio})</span>
              </>
            )}
          </button>
        </section>

        {/* Right: Video Player & Generated Clips */}
        <section className="lg:col-span-7 bg-white dark:bg-[#131722] rounded-2xl border border-slate-200/80 dark:border-slate-800/80 p-5 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Aperçu vidéo
            </h3>
            {activeVideo && (
              <a
                href={activeVideo.videoSrc}
                download={`video-ozzy-${activeVideo.aspectRatio.replace(":", "x")}.mp4`}
                className="min-h-[40px] px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs sm:text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-2 whitespace-nowrap"
              >
                <Download className="w-4 h-4" />
                <span>Télécharger .MP4</span>
              </a>
            )}
          </div>

          <div className="rounded-2xl bg-slate-950 border border-slate-800 min-h-[300px] sm:min-h-[380px] flex items-center justify-center p-4">
            {isGenerating ? (
              <div className="text-center space-y-3 text-slate-300">
                <Loader2 className="w-8 h-8 animate-spin mx-auto text-blue-500" />
                <p className="text-sm font-medium">
                  Animation en cours en format {aspectRatio}…
                </p>
                <p className="text-xs text-slate-400">
                  La synthèse vidéo peut prendre quelques dizaines de secondes.
                </p>
              </div>
            ) : activeVideo ? (
              <div
                className={`w-full overflow-hidden rounded-xl bg-black ${
                  activeVideo.aspectRatio === "9:16"
                    ? "max-w-[280px] aspect-[9/16]"
                    : "aspect-video"
                }`}
              >
                <video
                  key={activeVideo.id}
                  src={activeVideo.videoSrc}
                  controls
                  autoPlay
                  loop
                  playsInline
                  className="w-full h-full object-contain"
                />
              </div>
            ) : (
              <div className="text-center space-y-2 max-w-sm">
                <Film className="w-8 h-8 mx-auto text-slate-600" />
                <p className="text-sm font-medium text-slate-200">
                  Votre vidéo apparaîtra ici
                </p>
                <p className="text-xs text-slate-400">
                  Sélectionnez une photo, choisissez le format 16:9 ou 9:16 et lancez l'animation.
                </p>
              </div>
            )}
          </div>

          {videos.length > 0 && (
            <div className="space-y-2 pt-1">
              <span className="block text-xs font-medium text-slate-500 dark:text-slate-400">
                Vidéos générées ({videos.length})
              </span>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                {videos.map((v) => (
                  <button
                    key={v.id}
                    type="button"
                    onClick={() => setActiveVideo(v)}
                    className={`p-2 rounded-xl border text-left transition-colors ${
                      activeVideo?.id === v.id
                        ? "border-blue-600 bg-blue-50/60 dark:bg-blue-950/30"
                        : "border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-900"
                    }`}
                  >
                    <div className="h-20 rounded-lg overflow-hidden bg-slate-900 mb-1.5">
                      <img
                        src={v.thumbnailSrc}
                        alt=""
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    </div>
                    <div className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                      {v.aspectRatio} · {new Date(v.createdAt).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
