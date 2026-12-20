class VideoEngine {
  constructor(videoElement, options = {}) {
    this.video = videoElement;
    this.options = options;
    this.hls = null;
    this.isLive = false;
    this.currentSource = null;
    this.originalUrl = null;
    this.isProxyFallback = false;
    this._loadTimeoutId = null;
    this._mediaErrorCount = 0;
    this._triedDirectFallback = false;
    this.callbacks = {
      onTimeUpdate: null,
      onStateChange: null,
      onError: null,
      onLiveStatus: null,
    };

    this._initEvents();
  }

  _clearLoadTimeout() {
    if (this._loadTimeoutId) {
      clearTimeout(this._loadTimeoutId);
      this._loadTimeoutId = null;
    }
  }

  _startLoadTimeout(timeoutMs = 16000) {
    this._clearLoadTimeout();
    if (!this.isLive) return;
    this._loadTimeoutId = setTimeout(() => {
      this._loadTimeoutId = null;
      if (this.video.readyState < 2 || this.video.paused) {
        console.warn("[VideoEngine] Stream load timed out after", timeoutMs, "ms");
        this._failPlayback("Channel stream timed out or is offline");
      }
    }, timeoutMs);
  }

  _failPlayback(message, raw = null) {
    this._clearLoadTimeout();
    if (this.hls) {
      this.hls.destroy();
      this.hls = null;
    }
    if (this.callbacks.onError) {
      this.callbacks.onError({ code: 4, message, raw });
    }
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
    this.video.addEventListener("canplay", () => {
      this._clearLoadTimeout();
      this._emitState("playing");
    });
    this.video.addEventListener("playing", () => {
      this._clearLoadTimeout();
      this._emitState("playing");
    });

    this.video.addEventListener("error", () => {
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

      if (this.isLive && !this.isProxyFallback && this.originalUrl && !this.originalUrl.includes("/api/proxy/live")) {
        console.warn("[VideoEngine] Video element error on direct stream. Retrying via CORS relay proxy...");
        this._retryViaProxy();
        return;
      }

      this._clearLoadTimeout();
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
    this._mediaErrorCount = 0;
    this._triedDirectFallback = false;
    this.isLive = isLiveHint;

    if (this.callbacks.onLiveStatus) {
      this.callbacks.onLiveStatus(this.isLive, title);
    }

    if (!url || (!url.startsWith("http://") && !url.startsWith("https://") && !url.startsWith("/"))) {
      this._failPlayback("Unsupported stream protocol");
      return;
    }

    this._startLoadTimeout(16000);
    this._attachHls(url);
  }

  _attachHls(url) {
    this.currentSource = url;

    if (this.hls) {
      this.hls.destroy();
      this.hls = null;
    }

    const lower = url.toLowerCase().split("?")[0];
    const isDirectVideoFile = lower.endsWith(".mp4") || lower.endsWith(".webm") || lower.endsWith(".mkv") || lower.endsWith(".mov");
    const isHls = !isDirectVideoFile && (
      lower.includes(".m3u8") ||
      lower.includes("/manifest") ||
      lower.includes("hls") ||
      url.includes("/api/proxy/live") ||
      this.isLive
    );

    if (isHls && window.Hls && Hls.isSupported()) {
      this.hls = new Hls({
        enableWorker: true,
        lowLatencyMode: true,
        backBufferLength: 90,
        manifestLoadingTimeOut: 6000,
        manifestLoadingMaxRetry: 1,
        levelLoadingTimeOut: 6000,
        levelLoadingMaxRetry: 1,
        fragLoadingTimeOut: 8000,
        fragLoadingMaxRetry: 2,
      });
      this.hls.loadSource(url);
      this.hls.attachMedia(this.video);

      this.hls.on(Hls.Events.MANIFEST_PARSED, () => {
        const playPromise = this.video.play();
        if (playPromise !== undefined) {
          playPromise.catch(() => {
            this.video.muted = true;
            this.video.play().catch(() => {});
          });
        }
      });

      this.hls.on(Hls.Events.ERROR, (event, data) => {
        if (!data.fatal) return;

        switch (data.type) {
          case Hls.ErrorTypes.NETWORK_ERROR:
            if (!this.isProxyFallback && this.originalUrl) {
              this._retryViaProxy();
            } else if (this.isProxyFallback && this.originalUrl && !this._triedDirectFallback) {
              this._triedDirectFallback = true;
              this.isProxyFallback = false;
              this._attachHls(this.originalUrl);
            } else {
              this._failPlayback("Channel stream currently unavailable", data);
            }
            break;

          case Hls.ErrorTypes.MEDIA_ERROR:
            this._mediaErrorCount += 1;
            if (this._mediaErrorCount <= 2) {
              this.hls.recoverMediaError();
            } else {
              this._failPlayback("Stream media decoding failed", data);
            }
            break;

          default:
            if (!this.isProxyFallback && this.originalUrl) {
              this._retryViaProxy();
            } else {
              this._failPlayback("Channel stream currently unavailable", data);
            }
            break;
        }
      });
    } else if (this.video.canPlayType("application/vnd.apple.mpegurl") && isHls) {
      this.video.src = url;
      this.video.play().catch(() => {});
    } else {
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
