class VideoEngine {
  constructor(videoElement, options = {}) {
    this.video = videoElement;
    this.options = options;
    this.hls = null;
    this.isLive = false;
    this.currentSource = null;
    this.originalUrl = null;
    this.isProxyFallback = false;
    this.callbacks = {
      onTimeUpdate: null,
      onStateChange: null,
      onError: null,
      onLiveStatus: null,
    };

    this._initEvents();
  }

  _initEvents() {
    this.video.addEventListener("timeupdate", () => {
      if (this.callbacks.onTimeUpdate) {
        this.callbacks.onTimeUpdate({
          currentTime: this.video.currentTime,
          duration: this.video.duration || 0,
          isLive: this.isLive
        });
      }
    });

    this.video.addEventListener("play", () => this._emitState("playing"));
    this.video.addEventListener("pause", () => this._emitState("paused"));
    this.video.addEventListener("ended", () => this._emitState("ended"));
    this.video.addEventListener("waiting", () => this._emitState("buffering"));
    this.video.addEventListener("playing", () => this._emitState("playing"));

    this.video.addEventListener("error", (e) => {
      const err = this.video.error;
      let msg = "Playback error";
      if (err) {
        switch (err.code) {
          case 1: msg = "Playback aborted by user"; break;
          case 2: msg = "Network error loading video"; break;
          case 3: msg = "Video decoding error (corrupted bitstream or missing headers)"; break;
          case 4: msg = "Format/codec not supported natively by decoder"; break;
        }
      }

      // Auto-fallback if error occurred on direct stream
      if (this.isLive && !this.isProxyFallback && this.originalUrl && !this.originalUrl.includes("/api/proxy/live")) {
        console.warn("[VideoEngine] Video element error on direct stream. Retrying via CORS relay proxy...");
        this._retryViaProxy();
        return;
      }

      if (this.callbacks.onError) {
        this.callbacks.onError({ code: err ? err.code : 0, message: msg, raw: err });
      }
    });
  }

  _emitState(state) {
    if (this.callbacks.onStateChange) {
      this.callbacks.onStateChange(state);
    }
  }

  _retryViaProxy() {
    if (this.isProxyFallback || !this.originalUrl) return;
    this.isProxyFallback = true;
    const origin = window.location.origin;
    const proxyUrl = `${origin}/api/proxy/live.m3u8?url=${encodeURIComponent(this.originalUrl)}`;
    console.log(`[VideoEngine] Auto-switching to relay proxy: ${proxyUrl}`);
    this._attachHls(proxyUrl);
  }

  loadSource(url, isLiveHint = false, title = "") {
    this.originalUrl = url;
    this.isProxyFallback = false;
    this.isLive = isLiveHint;

    if (this.callbacks.onLiveStatus) {
      this.callbacks.onLiveStatus(this.isLive, title);
    }

    // Try direct source first for maximum speed and zero proxy overhead.
    // If CORS or network blocking occurs, the engine will automatically switch to relay proxy.
    this._attachHls(url);
  }

  _attachHls(url) {
    this.currentSource = url;

    // Clean up existing HLS instance
    if (this.hls) {
      this.hls.destroy();
      this.hls = null;
    }

    const isHls = url.includes(".m3u8") || url.includes("/manifest") || url.includes("hls") || url.includes("/api/proxy/live") || this.isLive;

    if (isHls && window.Hls && Hls.isSupported()) {
      this.hls = new Hls({
        enableWorker: true,
        lowLatencyMode: true,
        backBufferLength: 90,
        manifestLoadingTimeOut: 10000,
        manifestLoadingMaxRetry: 2,
        levelLoadingTimeOut: 10000,
        fragLoadingTimeOut: 12000,
      });
      this.hls.loadSource(url);
      this.hls.attachMedia(this.video);

      this.hls.on(Hls.Events.MANIFEST_PARSED, () => {
        const playPromise = this.video.play();
        if (playPromise !== undefined) {
          playPromise.catch((e) => {
            console.warn("Autoplay was blocked by browser policy. Retrying muted...", e);
            this.video.muted = true;
            this.video.play().catch((err) => console.error("Muted play failed:", err));
          });
        }
      });

      this.hls.on(Hls.Events.ERROR, (event, data) => {
        if (data.fatal) {
          switch (data.type) {
            case Hls.ErrorTypes.NETWORK_ERROR:
              console.warn("HLS network error:", data);
              if (!this.isProxyFallback && this.originalUrl) {
                this._retryViaProxy();
              } else if (this.isProxyFallback && this.originalUrl) {
                // If proxy failed, try direct original URL as fallback
                console.warn("[VideoEngine] Proxy failed, falling back to direct URL...");
                this.isProxyFallback = false;
                const fallbackUrl = this.originalUrl;
                this.originalUrl = null; // prevent loop
                this._attachHls(fallbackUrl);
              } else {
                this.hls.startLoad();
              }
              break;
            case Hls.ErrorTypes.MEDIA_ERROR:
              console.warn("HLS media error, recovering...", data);
              this.hls.recoverMediaError();
              break;
            default:
              console.error("Unrecoverable HLS error:", data);
              if (!this.isProxyFallback && this.originalUrl) {
                this._retryViaProxy();
              } else {
                this.hls.destroy();
                if (this.callbacks.onError) {
                  this.callbacks.onError({ code: 4, message: "Channel stream currently unavailable", raw: data });
                }
              }
              break;
          }
        }
      });
    } else if (this.video.canPlayType("application/vnd.apple.mpegurl") && isHls) {
      // Native Safari/iOS HLS
      this.video.src = url;
      this.video.play().catch(() => {});
    } else {
      // Direct file stream (MP4, WebM, local partial HTTP stream)
      this.video.src = url;
      this.video.play().catch(() => {});
    }
  }

  togglePlay() {
    if (this.video.paused) {
      this.video.play().catch(() => {});
    } else {
      this.video.pause();
    }
  }

  seek(seconds) {
    if (this.video.duration && !this.isLive) {
      this.video.currentTime = Math.max(0, Math.min(this.video.duration, seconds));
    }
  }

  skip(delta) {
    if (!this.isLive) {
      this.seek(this.video.currentTime + delta);
    }
  }

  setVolume(vol) {
    this.video.volume = Math.max(0, Math.min(1, vol));
    this.video.muted = (this.video.volume === 0);
  }

  toggleMute() {
    this.video.muted = !this.video.muted;
  }

  setPlaybackRate(rate) {
    this.video.playbackRate = rate;
  }

  toggleFullscreen(containerElement) {
    const target = containerElement || this.video;
    if (!document.fullscreenElement) {
      if (target.requestFullscreen) {
        target.requestFullscreen();
      } else if (target.webkitRequestFullscreen) {
        target.webkitRequestFullscreen();
      }
    } else {
      if (document.exitFullscreen) {
        document.exitFullscreen();
      }
    }
  }

  async togglePictureInPicture() {
    if (document.pictureInPictureElement) {
      await document.exitPictureInPicture();
    } else if (document.pictureInPictureEnabled && !this.video.disablePictureInPicture) {
      await this.video.requestPictureInPicture();
    }
  }

  static formatTime(seconds) {
    if (!seconds || isNaN(seconds) || seconds < 0) return "00:00";
    const sec = Math.floor(seconds % 60);
    const min = Math.floor((seconds / 60) % 60);
    const hrs = Math.floor(seconds / 3600);

    const pad = (n) => (n < 10 ? "0" + n : n);

    if (hrs > 0) {
      return `${pad(hrs)}:${pad(min)}:${pad(sec)}`;
    }
    return `${pad(min)}:${pad(sec)}`;
  }
}
