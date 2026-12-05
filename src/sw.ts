import {
  cleanupOutdatedCaches,
  createHandlerBoundToURL,
  precacheAndRoute,
} from "workbox-precaching";
import { NavigationRoute, registerRoute } from "workbox-routing";
import { CacheFirst } from "workbox-strategies";
import { ExpirationPlugin } from "workbox-expiration";
import { CacheableResponsePlugin } from "workbox-cacheable-response";

interface ManifestEntry {
  url: string;
  revision: string | null;
}

declare global {
  interface Window {
    __WB_MANIFEST: Array<string | ManifestEntry>;
  }
}

interface SwScope {
  skipWaiting: () => Promise<void>;
  clients: {
    claim: () => Promise<void>;
  };
  addEventListener: (
    type: string,
    listener: (event: SwExtendableEvent & SwFetchEvent) => void
  ) => void;
}

interface SwExtendableEvent {
  waitUntil: (promise: Promise<unknown>) => void;
}

interface SwFetchEvent {
  request: Request;
  respondWith: (response: Response | Promise<Response>) => void;
}

const sw = self as unknown as SwScope;
const SHARED_AUDIO_CACHE = "ozzylive-shared-audio-v1";

void sw.skipWaiting();

sw.addEventListener("activate", (event) => {
  event.waitUntil(sw.clients.claim());
});

cleanupOutdatedCaches();

// Literal self.__WB_MANIFEST is required by workbox injectManifest
const manifestEntries = self.__WB_MANIFEST || [];
precacheAndRoute(manifestEntries);

const hasPrecachedIndex = manifestEntries.some((entry) => {
  const url = typeof entry === "string" ? entry : entry.url;
  return url === "/index.html" || url === "index.html";
});

if (hasPrecachedIndex) {
  registerRoute(
    new NavigationRoute(createHandlerBoundToURL("/index.html"), {
      denylist: [/^\/api\//, /^\/ws\//, /^\/share-audio/],
    })
  );
}

registerRoute(
  /^https:\/\/fonts\.googleapis\.com\/.*/i,
  new CacheFirst({
    cacheName: "google-fonts-cache",
    plugins: [
      new ExpirationPlugin({
        maxEntries: 10,
        maxAgeSeconds: 60 * 60 * 24 * 365,
      }),
      new CacheableResponsePlugin({
        statuses: [0, 200],
      }),
    ],
  }),
  "GET"
);

registerRoute(
  /^https:\/\/fonts\.gstatic\.com\/.*/i,
  new CacheFirst({
    cacheName: "gstatic-fonts-cache",
    plugins: [
      new ExpirationPlugin({
        maxEntries: 10,
        maxAgeSeconds: 60 * 60 * 24 * 365,
      }),
      new CacheableResponsePlugin({
        statuses: [0, 200],
      }),
    ],
  }),
  "GET"
);

// Intercept Web Share Target POST from WhatsApp / Facebook Messenger / Files app
sw.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (event.request.method === "POST" && url.pathname === "/share-audio") {
    event.respondWith(
      (async () => {
        try {
          const formData = await event.request.formData();
          const audioEntry = formData.get("audio");
          const titleEntry = formData.get("title");
          const textEntry = formData.get("text");

          const cache = await caches.open(SHARED_AUDIO_CACHE);

          if (audioEntry instanceof File) {
            const safeName = audioEntry.name || "vocal-partage.ogg";
            const headers = new Headers({
              "Content-Type": audioEntry.type || "audio/ogg",
              "X-Shared-Filename": encodeURIComponent(safeName),
            });
            await cache.put(
              "/_shared-audio-payload",
              new Response(audioEntry, { headers })
            );
          } else {
            const sharedText = [
              typeof titleEntry === "string" ? titleEntry : "",
              typeof textEntry === "string" ? textEntry : "",
            ]
              .filter(Boolean)
              .join(" ")
              .trim();

            if (sharedText) {
              await cache.put(
                "/_shared-text-payload",
                new Response(sharedText, {
                  headers: { "Content-Type": "text/plain; charset=utf-8" },
                })
              );
            }
          }
        } catch {
          // Ignore malformed share payloads and still redirect to app
        }
        return Response.redirect("/?shared=1", 303);
      })()
    );
  }
});
