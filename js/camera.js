export class Camera {
  constructor(video) {
    this.video = video;
    this.stream = null;
    video.muted = true;
    video.setAttribute("playsinline", "");
    video.setAttribute("autoplay", "");
  }

  async start() {
    if (this.stream) return;
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error("Kamera kullanılamıyor. Sayfa HTTPS (veya localhost) üzerinden açılmalıdır.");
    }
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: "environment" }, width: { ideal: 1920 }, height: { ideal: 1080 } },
        audio: false,
      });
    } catch (e) {
      if (e.name === "NotAllowedError") throw new Error("Kamera izni verilmedi. Ayarlardan izin verin ya da 'Fotoğraf Yükle' modunu kullanın.");
      if (e.name === "NotFoundError") throw new Error("Kamera bulunamadı. 'Fotoğraf Yükle' modunu kullanabilirsiniz.");
      throw new Error("Kamera açılamadı: " + (e.message || e.name));
    }
    this.video.srcObject = this.stream;
    await this.video.play();
  }

  stop() {
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
    this.video.srcObject = null;
  }

  get ready() { return !!this.stream && this.video.readyState >= 2 && this.video.videoWidth > 0; }
}
