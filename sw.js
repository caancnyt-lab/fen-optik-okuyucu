const CACHE = "optik-v6";
const OPENCV = "https://docs.opencv.org/4.x/opencv.js";
const SHELL = ["./", "index.html", "style.css", "manifest.json", "layout.json", "layout-dikey.json",
  "js/app.js", "js/storage.js", "js/cv-loader.js", "js/omr.js", "js/grading.js",
  "js/camera.js", "js/ui-exam.js", "js/ui-scan.js", "js/ui-review.js", "js/ui-results.js", "js/sync.js", "js/analysis.js", "js/ui-analysis.js", "js/ui-settings.js"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const sameOrigin = new URL(req.url).origin === location.origin;
  if (req.url === OPENCV) {
    // OpenCV.js büyük: önbellekten ver, yoksa ağdan alıp sakla (çevrimdışı kullanım için).
    e.respondWith(caches.match(req).then((hit) => hit || fetch(req).then((res) => {
      const copy = res.clone();
      caches.open(CACHE).then((c) => c.put(req, copy));
      return res;
    })));
  } else if (sameOrigin) {
    e.respondWith(fetch(req).then((res) => {
      const copy = res.clone();
      caches.open(CACHE).then((c) => c.put(req, copy));
      return res;
    }).catch(() => caches.match(req)));
  }
});
