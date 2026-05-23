// ⚠️ BUMP THIS VERSION every time you update script.js / style.css / index.html
// Changing this forces the browser to ditch the old cache and fetch fresh files.
const CACHE_NAME = "harieshwar-titanium-v6";

const STATIC_ASSETS = [
  "https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.4.0/css/all.min.css",
  "https://fonts.googleapis.com/css2?family=Inter:wght@300;400;600;800&family=JetBrains+Mono:wght@400;700&display=swap",
  "https://cdnjs.cloudflare.com/ajax/libs/prism/1.29.0/themes/prism-tomorrow.min.css",
  "https://cdn.jsdelivr.net/npm/marked/marked.min.js",
  "https://cdnjs.cloudflare.com/ajax/libs/prism/1.29.0/prism.min.js",
  "https://cdnjs.cloudflare.com/ajax/libs/prism/1.29.0/plugins/autoloader/prism-autoloader.min.js",
  "https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js",
  "https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js",
  "https://cdn.jsdelivr.net/npm/pptxgenjs@3.12.0/dist/pptxgen.bundle.js"
];

// Install — only cache CDN assets, NOT local files (so updates take effect immediately)
self.addEventListener("install", (evt) => {
  self.skipWaiting(); // activate immediately
  evt.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(STATIC_ASSETS))
  );
});

// Activate — delete all old caches
self.addEventListener("activate", (evt) => {
  evt.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim()) // take control immediately
  );
});

// Fetch strategy:
//   • Local files (index.html, script.js, style.css) → NETWORK FIRST, cache as fallback
//   • API calls → never cache
//   • CDN assets → cache first
self.addEventListener("fetch", (evt) => {
  const url = evt.request.url;

  // Never cache API calls
  if (
    url.includes("generativelanguage.googleapis.com") ||
    url.includes("together.xyz") ||
    url.includes("pollinations.ai") ||
    url.includes("lexica.art") ||
    url.includes("huggingface.co") ||
    url.includes("corsproxy.io")
  ) {
    return;
  }

  // Local app files → network first (ensures updates are always picked up)
  if (url.endsWith(".js") || url.endsWith(".css") || url.endsWith(".html") || url.endsWith("/")) {
    evt.respondWith(
      fetch(evt.request)
        .then((res) => {
          const clone = res.clone();
          caches.open(CACHE_NAME).then((c) => c.put(evt.request, clone));
          return res;
        })
        .catch(() => caches.match(evt.request))
    );
    return;
  }

  // CDN assets → cache first
  evt.respondWith(
    caches.match(evt.request).then((cached) => cached || fetch(evt.request))
  );
});