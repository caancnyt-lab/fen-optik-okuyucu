export const OPENCV_URL = "https://docs.opencv.org/4.x/opencv.js";

// OpenCV.js'yi resmi CDN'den yükler; hazır olunca (cv.Mat mevcut) çözülür.
export function loadOpenCV(onStatus) {
  return new Promise((resolve, reject) => {
    const t0 = Date.now();
    let timer;
    const finish = (err) => {
      clearInterval(timer);
      err ? reject(err) : resolve();
    };
    const s = document.createElement("script");
    s.async = true;
    s.src = OPENCV_URL;
    s.onerror = () => finish(new Error("OpenCV.js indirilemedi. İnternet bağlantısını kontrol edin."));
    s.onload = () => {
      const c = window.cv;
      if (c && !c.Mat && typeof c.then === "function") c.then((m) => { if (m && m.Mat) window.cv = m; });
    };
    document.head.appendChild(s);
    timer = setInterval(() => {
      const sec = Math.round((Date.now() - t0) / 1000);
      if (window.cv && window.cv.Mat) return finish();
      if (sec > 120) return finish(new Error("OpenCV.js zaman aşımına uğradı."));
      onStatus(`OpenCV yükleniyor… ${sec} sn`);
    }, 250);
  });
}
