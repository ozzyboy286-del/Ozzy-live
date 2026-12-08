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
    listener: (event: SwExtendableEvent) => void
  ) => void;
}

interface SwExtendableEvent {
  waitUntil: (promise: Promise<unknown>) => void;
}

const sw = self as unknown as SwScope;

void sw.skipWaiting();

sw.addEventListener("activate", (event) => {
  event.waitUntil(sw.clients.claim());
});

cleanupOutdatedCaches();

const manifestEntries = self.__WB_MANIFEST || [];
precacheAndRoute(manifestEntries);

const hasPrecachedIndex = manifestEntries.some((entry) => {
  const url = typeof entry === "string" ? entry : entry.url;
  return url === "/index.html" || url === "index.html";
});

if (hasPrecachedIndex) {
  registerRoute(
    new NavigationRoute(createHandlerBoundToURL("/index.html"), {
      denylist: [/^\/api\//, /^\/ws\//],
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
