document.addEventListener("DOMContentLoaded", () => {
  const videoEl = document.getElementById("main-video");
  const player = new VideoEngine(videoEl);

  // App State
  let channelsData = [];
  let displayedChannels = [];
  let currentGroup = "All";
  let activeChannelIndex = -1;
  let currentFilePath = null;
  let kidsMode = localStorage.getItem("omniplayer_kids_mode") === "true";
  let favorites = new Set(JSON.parse(localStorage.getItem("omniplayer_favorites") || "[]"));

  function stripEmojis(str) {
    return String(str ?? "").replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{1F1E6}-\u{1F1FF}]/gu, "").trim();
  }

  function escapeHtml(str) {
    return String(str ?? "").replace(/[&<>"']/g, (ch) => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;"
    }[ch]));
  }

  function showToast(message, type = "info") {
    const container = document.getElementById("toast-container");
    if (!container) return;
    const toast = document.createElement("div");
    toast.className = `toast ${type}`;
    toast.textContent = message;
    container.appendChild(toast);
    setTimeout(() => {
      toast.style.opacity = "0";
      toast.style.transition = "opacity 0.25s ease";
      setTimeout(() => toast.remove(), 260);
    }, 3200);
  }

  function saveFavorites() {
    localStorage.setItem("omniplayer_favorites", JSON.stringify([...favorites]));
  }

  // DOM Elements
  const playBtn = document.getElementById("btn-play");
  const seekBar = document.getElementById("seek-bar");
  const timeDisplay = document.getElementById("time-display");
  const volumeSlider = document.getElementById("volume-slider");
  const muteBtn = document.getElementById("btn-mute");
  const fullscreenBtn = document.getElementById("btn-fullscreen");
  const pipBtn = document.getElementById("btn-pip");
  const emptyState = document.getElementById("empty-player-state");
  const btnEmptyPlay = document.getElementById("btn-empty-play");

  const playerLoadingState = document.getElementById("player-loading-state");
  const playerErrorState = document.getElementById("player-error-state");
  const loadingChannelName = document.getElementById("loading-channel-name");
  const errorChannelName = document.getElementById("error-channel-name");
  const btnNextOnError = document.getElementById("btn-next-on-error");
  const btnRetryChannel = document.getElementById("btn-retry-channel");

  const nowPlayingBanner = document.getElementById("now-playing-banner");
  const bannerLogo = document.getElementById("banner-logo");
  const bannerTitle = document.getElementById("banner-title");
  const bannerCountry = document.getElementById("banner-country");
  const bannerCategory = document.getElementById("banner-category");

  const channelsGrid = document.getElementById("channels-grid");
  const categoriesScroll = document.getElementById("categories-scroll");
  const searchInput = document.getElementById("channel-search");

  // Nav Views
  const navGuide = document.getElementById("nav-guide");
  const navTheater = document.getElementById("nav-theater");
  const navSettings = document.getElementById("nav-settings");
  const navRepair = document.getElementById("nav-repair");

  const viewGuide = document.getElementById("view-guide");
  const viewSettings = document.getElementById("view-settings");
  const viewRepair = document.getElementById("view-repair");

  const btnSurprise = document.getElementById("btn-surprise");

  // Surfing & Flipper Buttons
  const btnPrevChannel = document.getElementById("btn-prev-channel");
  const btnNextChannel = document.getElementById("btn-next-channel");
  const btnSurfPrev = document.getElementById("btn-surf-prev");
  const btnSurfNext = document.getElementById("btn-surf-next");

  const btnOpenFile = document.getElementById("btn-open-file");
  const btnImportM3u = document.getElementById("btn-import-m3u");
  const m3uModal = document.getElementById("m3u-modal");
  const btnCloseM3u = document.getElementById("btn-close-m3u");
  const btnSubmitM3u = document.getElementById("btn-submit-m3u");

  // ================= VIEW SWITCHER =================
  function switchView(target) {
    [navGuide, navTheater, navSettings, navRepair].forEach(b => b.classList.remove("active"));
    viewGuide.style.display = "none";
    viewSettings.style.display = "none";
    viewRepair.style.display = "none";
    document.body.classList.remove("theater-active");

    if (target === "guide") {
      navGuide.classList.add("active");
      viewGuide.style.display = "flex";
    } else if (target === "theater") {
      navTheater.classList.add("active");
      viewGuide.style.display = "flex";
      document.body.classList.add("theater-active");
    } else if (target === "settings") {
      navSettings.classList.add("active");
      viewSettings.style.display = "block";
      loadNetworkInfo();
    } else if (target === "repair") {
      navRepair.classList.add("active");
      viewRepair.style.display = "flex";
    }
  }

  navGuide.addEventListener("click", () => switchView("guide"));
  navTheater.addEventListener("click", () => switchView("theater"));
  navSettings.addEventListener("click", () => switchView("settings"));
  navRepair.addEventListener("click", () => switchView("repair"));
  document.getElementById("brand-home").addEventListener("click", () => switchView("guide"));

  // ================= SETTINGS CONTROLS =================
  document.querySelectorAll(".ratio-btn").forEach(btn => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".ratio-btn").forEach(b => b.classList.remove("active"));
      btn.classList.add("active");
      const fit = btn.getAttribute("data-fit");
      videoEl.style.objectFit = fit;
    });
  });

  const btnCopyIp = document.getElementById("btn-copy-ip");
  const settingsLanUrl = document.getElementById("settings-lan-url");
  const settingsLanQr = document.getElementById("settings-lan-qr");

  async function loadNetworkInfo() {
    if (!settingsLanUrl) return;
    try {
      const res = await fetch("/api/network");
      const data = await res.json();
      settingsLanUrl.textContent = data.lan_url || window.location.origin;
      if (settingsLanQr) {
        settingsLanQr.src = `/api/network/qr?t=${Date.now()}`;
      }
    } catch (_) {
      settingsLanUrl.textContent = window.location.origin;
    }
  }

  function copyTextToClipboard(text) {
    if (navigator.clipboard && window.isSecureContext) {
      return navigator.clipboard.writeText(text);
    }
    return new Promise((resolve, reject) => {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      try {
        document.execCommand("copy");
        resolve();
      } catch (err) {
        reject(err);
      } finally {
        document.body.removeChild(ta);
      }
    });
  }

  if (btnCopyIp && settingsLanUrl) {
    btnCopyIp.addEventListener("click", () => {
      const urlText = settingsLanUrl.innerText.trim();
      copyTextToClipboard(urlText).then(() => {
        btnCopyIp.innerText = "Copied!";
        setTimeout(() => { btnCopyIp.innerText = "Copy URL"; }, 2000);
      }).catch(() => {
        btnCopyIp.innerText = "Copy failed";
        setTimeout(() => { btnCopyIp.innerText = "Copy URL"; }, 2000);
      });
    });
  }

  const btnLoadFreeTv = document.getElementById("btn-load-freetv");
  if (btnLoadFreeTv) {
    btnLoadFreeTv.addEventListener("click", async () => {
      btnLoadFreeTv.innerText = "Loading Free-TV channels...";
      try {
        const res = await fetch("/api/channels/load-github-repo?preset=freetv", { method: "POST" });
        const data = await res.json();
        showToast(`Loaded ${data.channels_added} channels from Free-TV`, "success");
        await loadChannels();
      } catch (e) {
        showToast("Failed to load: " + e.message, "error");
      } finally {
        btnLoadFreeTv.innerText = "Load Free-TV Worldwide HD";
      }
    });
  }

  const btnLoadAllIndia = document.getElementById("btn-load-all-india");
  if (btnLoadAllIndia) {
    btnLoadAllIndia.addEventListener("click", async () => {
      btnLoadAllIndia.innerText = "Syncing India channels...";
      try {
        const res = await fetch("/api/channels/load-github-repo?preset=iptv_org_india", { method: "POST" });
        const data = await res.json();
        showToast(`Synced ${data.channels_added} channels from India repository`, "success");
        await loadChannels();
      } catch (e) {
        showToast("Failed to load: " + e.message, "error");
      } finally {
        btnLoadAllIndia.innerText = "Sync India Repository";
      }
    });
  }

  const toggleKidsMode = document.getElementById("toggle-kids-mode");
  if (toggleKidsMode) {
    toggleKidsMode.checked = kidsMode;
    toggleKidsMode.addEventListener("change", async () => {
      kidsMode = toggleKidsMode.checked;
      localStorage.setItem("omniplayer_kids_mode", String(kidsMode));
      currentGroup = "All";
      renderLimit = 80;
      await loadChannels();
      showToast(kidsMode ? "Kids Safe Mode enabled" : "Kids Safe Mode disabled", "info");
    });
  }

  const btnQuitApp = document.getElementById("btn-quit-app");
  if (btnQuitApp) {
    btnQuitApp.addEventListener("click", async () => {
      if (confirm("Are you sure you want to completely exit OmniPlayer?")) {
        try {
          await fetch("/api/app/quit", { method: "POST" });
        } catch (_) {}
        window.close();
      }
    });
  }

  // ================= PLAYER CALLBACKS =================
  player.callbacks.onStateChange = (state) => {
    if (state === "playing") {
      playBtn.innerHTML = `<svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" stroke="none"><rect x="6" y="4" width="4" height="16"/><rect x="14" y="4" width="4" height="16"/></svg>`;
      emptyState.style.display = "none";
      if (playerLoadingState) playerLoadingState.style.display = "none";
      if (playerErrorState) playerErrorState.style.display = "none";
    } else {
      playBtn.innerHTML = `<svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" stroke="none"><polygon points="6 4 20 12 6 20 6 4"/></svg>`;
    }
  };

  player.callbacks.onTimeUpdate = ({ currentTime, duration, isLive }) => {
    if (isLive) {
      seekBar.value = 100;
      seekBar.disabled = true;
      timeDisplay.textContent = "LIVE";
    } else {
      seekBar.disabled = false;
      if (duration > 0) {
        seekBar.value = (currentTime / duration) * 100;
        timeDisplay.textContent = `${VideoEngine.formatTime(currentTime)} / ${VideoEngine.formatTime(duration)}`;
      } else {
        timeDisplay.textContent = VideoEngine.formatTime(currentTime);
      }
    }
  };

  player.callbacks.onError = (err) => {
    console.error("Playback error:", err);
    if (playerLoadingState) playerLoadingState.style.display = "none";
    if (currentFilePath) {
      showRepairBanner(currentFilePath, err.message);
    } else {
      if (playerErrorState) playerErrorState.style.display = "flex";
      const chName = (displayedChannels[activeChannelIndex]?.name) || "Channel";
      if (errorChannelName) errorChannelName.textContent = `${chName} is offline`;
      bannerCountry.textContent = "Offline";
    }
  };

  if (btnNextOnError) {
    btnNextOnError.addEventListener("click", () => surfChannel(1));
  }
  if (btnRetryChannel) {
    btnRetryChannel.addEventListener("click", () => {
      if (activeChannelIndex !== -1) playChannelByIndex(activeChannelIndex);
    });
  }

  // ================= CONTROLS BINDING =================
  playBtn.addEventListener("click", () => player.togglePlay());
  videoEl.addEventListener("click", () => player.togglePlay());

  seekBar.addEventListener("input", (e) => {
    if (videoEl.duration && !player.isLive) {
      const targetTime = (e.target.value / 100) * videoEl.duration;
      player.seek(targetTime);
    }
  });

  volumeSlider.addEventListener("input", (e) => {
    player.setVolume(e.target.value);
  });

  muteBtn.addEventListener("click", () => {
    player.toggleMute();
    volumeSlider.value = videoEl.muted ? 0 : videoEl.volume;
  });

  fullscreenBtn.addEventListener("click", () => {
    player.toggleFullscreen(document.querySelector(".video-wrapper"));
  });

  pipBtn.addEventListener("click", () => player.togglePictureInPicture());

  // ================= CHANNEL SURFING =================
  function surfChannel(delta) {
    if (displayedChannels.length === 0) return;
    if (activeChannelIndex === -1) {
      playChannelByIndex(0);
      return;
    }
    let nextIdx = activeChannelIndex + delta;
    if (nextIdx < 0) nextIdx = displayedChannels.length - 1;
    if (nextIdx >= displayedChannels.length) nextIdx = 0;
    playChannelByIndex(nextIdx);
  }

  btnPrevChannel.addEventListener("click", (e) => { e.stopPropagation(); surfChannel(-1); });
  btnNextChannel.addEventListener("click", (e) => { e.stopPropagation(); surfChannel(1); });
  btnSurfPrev.addEventListener("click", () => surfChannel(-1));
  btnSurfNext.addEventListener("click", () => surfChannel(1));

  function playRandomChannel() {
    if (displayedChannels.length === 0) return;
    const randIdx = Math.floor(Math.random() * displayedChannels.length);
    playChannelByIndex(randIdx);
  }

  btnSurprise.addEventListener("click", playRandomChannel);
  if (btnEmptyPlay) {
    btnEmptyPlay.addEventListener("click", () => {
      // Find Colors Cineplex or first working Indian channel
      const targetIdx = displayedChannels.findIndex(c => c.name.toLowerCase().includes("cineplex") || c.name.toLowerCase().includes("aaj tak") || c.name.toLowerCase().includes("jalwa"));
      if (targetIdx !== -1) {
        playChannelByIndex(targetIdx);
      } else if (displayedChannels.length > 0) {
        playChannelByIndex(0);
      }
    });
  }

  // ================= KEYBOARD & TV REMOTE SHORTCUTS =================
  window.addEventListener("keydown", (e) => {
    if (["input", "textarea"].includes(document.activeElement.tagName.toLowerCase())) {
      return;
    }
    switch (e.code) {
      case "Space":
        e.preventDefault();
        player.togglePlay();
        break;
      case "PageUp":
      case "KeyN":
      case "BracketRight":
        e.preventDefault();
        surfChannel(1);
        break;
      case "PageDown":
      case "KeyP":
      case "BracketLeft":
        e.preventDefault();
        surfChannel(-1);
        break;
      case "ArrowLeft":
        if (e.target.tagName !== "DIV") {
          e.preventDefault();
          player.skip(-5);
        }
        break;
      case "ArrowRight":
        if (e.target.tagName !== "DIV") {
          e.preventDefault();
          player.skip(5);
        }
        break;
      case "ArrowUp":
        if (e.target.tagName !== "DIV") {
          e.preventDefault();
          player.setVolume(videoEl.volume + 0.1);
          volumeSlider.value = videoEl.volume;
        }
        break;
      case "ArrowDown":
        if (e.target.tagName !== "DIV") {
          e.preventDefault();
          player.setVolume(videoEl.volume - 0.1);
          volumeSlider.value = videoEl.volume;
        }
        break;
      case "KeyF":
        e.preventDefault();
        player.toggleFullscreen(document.querySelector(".video-wrapper"));
        break;
      case "KeyM":
        e.preventDefault();
        player.toggleMute();
        break;
      case "KeyT":
        e.preventDefault();
        switchView(document.body.classList.contains("theater-active") ? "guide" : "theater");
        break;
      case "Escape":
        if (m3uModal.classList.contains("visible")) {
          m3uModal.classList.remove("visible");
        } else if (document.body.classList.contains("theater-active")) {
          switchView("guide");
        }
        break;
    }
  });

  // Auto-hide Now Playing banner after brief inactivity
  const playerColumn = document.getElementById("player-column");
  let idleTimer = null;
  function wakePlayerUi() {
    if (!playerColumn) return;
    playerColumn.classList.remove("idle-ui");
    clearTimeout(idleTimer);
    idleTimer = setTimeout(() => {
      if (!videoEl.paused && !currentFilePath) {
        playerColumn.classList.add("idle-ui");
      }
    }, 3500);
  }
  if (playerColumn) {
    playerColumn.addEventListener("mousemove", wakePlayerUi);
    playerColumn.addEventListener("touchstart", wakePlayerUi, { passive: true });
  }

  // ================= LOAD & RENDER CHANNELS =================
  async function loadChannels() {
    try {
      const res = await fetch(kidsMode ? "/api/channels?kids=true" : "/api/channels");
      const data = await res.json();
      channelsData = data.channels || [];
      const cats = data.categories || ["All"];
      renderCategories(["All", "Favorites", ...cats.filter(c => c !== "All")]);
      renderChannelsGrid();
    } catch (err) {
      console.error("Failed to load channels:", err);
      showToast("Could not load channels", "error");
    }
  }

  function renderCategories(categories) {
    categoriesScroll.innerHTML = "";
    categories.forEach((cat) => {
      const chip = document.createElement("div");
      chip.tabIndex = 0;
      chip.className = `cat-chip ${cat.toLowerCase() === currentGroup.toLowerCase() ? "active" : ""}`;
      
      let count = 0;
      if (cat === "All") {
        count = channelsData.length;
      } else if (cat === "Favorites") {
        count = channelsData.filter(ch => favorites.has(ch.url)).length;
      } else {
        count = channelsData.filter(ch => ch.group.toLowerCase() === cat.toLowerCase()).length;
      }
      const labelText = stripEmojis(cat) || cat;
      chip.innerHTML = `<span>${escapeHtml(labelText)}</span><span class="cat-count">${count.toLocaleString()}</span>`;

      const selectCat = () => {
        currentGroup = cat;
        renderLimit = 80;
        document.querySelectorAll(".cat-chip").forEach((c) => c.classList.remove("active"));
        chip.classList.add("active");
        renderChannelsGrid();
      };

      chip.addEventListener("click", selectCat);
      chip.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          selectCat();
        }
      });

      categoriesScroll.appendChild(chip);
    });
  }

  let renderLimit = 80;

  function renderChannelsGrid() {
    channelsGrid.innerHTML = "";
    const query = searchInput.value.trim().toLowerCase();

    displayedChannels = channelsData.filter((ch) => {
      const matchGroup =
        currentGroup === "All" ||
        (currentGroup === "Favorites" ? favorites.has(ch.url) : ch.group.toLowerCase() === currentGroup.toLowerCase());
      const matchQuery = !query || ch.name.toLowerCase().includes(query) || ch.group.toLowerCase().includes(query) || (ch.country && ch.country.toLowerCase().includes(query));
      return matchGroup && matchQuery;
    });

    if (displayedChannels.length === 0) {
      channelsGrid.innerHTML = `
        <div class="empty-grid-state">
          <div>No channels found</div>
          <p>Select another category or clear search</p>
        </div>
      `;
      return;
    }

    const visibleSlice = displayedChannels.slice(0, renderLimit);

    visibleSlice.forEach((ch, idx) => {
      const card = document.createElement("div");
      card.tabIndex = 0;
      card.className = `channel-card ${idx === activeChannelIndex ? "active" : ""}`;
      card.id = `channel-card-${idx}`;

      const initials = escapeHtml((ch.name || "TV").substring(0, 2).toUpperCase());
      const safeName = escapeHtml(ch.name);
      const safeGroup = escapeHtml(stripEmojis(ch.group) || ch.group);
      const safeLogo = escapeHtml(ch.logo);
      const isFav = favorites.has(ch.url);
      let logoImg;
      if (ch.logo && ch.logo.startsWith("http")) {
        logoImg = `<img src="${safeLogo}" alt="${safeName}" onerror="this.style.display='none'; this.nextElementSibling.style.display='flex';" />
                   <div class="card-logo-fallback" style="display:none;">${initials}</div>`;
      } else {
        logoImg = `<div class="card-logo-fallback">${initials}</div>`;
      }

      const countryLabel = escapeHtml(stripEmojis(ch.country || "India") || "India");

      card.innerHTML = `
        <div class="card-thumb">
          <button class="card-fav-btn ${isFav ? "is-fav" : ""}" type="button" title="${isFav ? "Remove favorite" : "Add favorite"}">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="${isFav ? "currentColor" : "none"}" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>
          </button>
          ${logoImg}
        </div>
        <div class="card-details">
          <div class="card-title" title="${safeName}">${safeName}</div>
          <div class="card-sub-info">
            <span class="card-country">${countryLabel}</span>
            <span class="card-category">${safeGroup}</span>
          </div>
        </div>
      `;

      const favBtn = card.querySelector(".card-fav-btn");
      favBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        if (favorites.has(ch.url)) {
          favorites.delete(ch.url);
          showToast(`Removed ${ch.name} from Favorites`, "info");
        } else {
          favorites.add(ch.url);
          showToast(`Added ${ch.name} to Favorites`, "success");
        }
        saveFavorites();
        const cats = [...new Set(channelsData.map(c => c.group))];
        renderCategories(["All", "Favorites", ...cats]);
        renderChannelsGrid();
      });

      card.addEventListener("click", () => {
        playChannelByIndex(idx);
      });

      card.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          playChannelByIndex(idx);
        }
      });

      channelsGrid.appendChild(card);
    });

    if (displayedChannels.length > renderLimit) {
      const loadMoreContainer = document.createElement("div");
      loadMoreContainer.className = "load-more-row";
      const loadMoreBtn = document.createElement("button");
      loadMoreBtn.type = "button";
      loadMoreBtn.className = "btn-secondary";
      const remaining = displayedChannels.length - renderLimit;
      loadMoreBtn.innerText = `Load more (${remaining.toLocaleString()} remaining)`;
      loadMoreBtn.addEventListener("click", () => {
        renderLimit += 80;
        renderChannelsGrid();
      });
      loadMoreContainer.appendChild(loadMoreBtn);
      channelsGrid.appendChild(loadMoreContainer);
    }
  }

  function playChannelByIndex(idx) {
    if (idx < 0 || idx >= displayedChannels.length) return;
    activeChannelIndex = idx;
    const ch = displayedChannels[idx];

    // Immediately hide empty welcome state and error state, show live connecting spinner
    if (emptyState) emptyState.style.display = "none";
    if (playerErrorState) playerErrorState.style.display = "none";
    if (playerLoadingState) playerLoadingState.style.display = "flex";
    if (loadingChannelName) loadingChannelName.textContent = `Connecting to ${ch.name}...`;

    // Highlight card
    document.querySelectorAll(".channel-card").forEach((c) => c.classList.remove("active"));
    const activeCard = document.getElementById(`channel-card-${idx}`);
    if (activeCard) {
      activeCard.classList.add("active");
      activeCard.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }

    // Update banner with channel name, country, and category
    nowPlayingBanner.style.display = "flex";
    bannerTitle.textContent = ch.name;
    bannerCountry.textContent = stripEmojis(ch.country || "India") || "India";
    bannerCategory.textContent = stripEmojis(ch.group) || ch.group;
    if (ch.logo && ch.logo.startsWith("http")) {
      bannerLogo.innerHTML = `<img src="${escapeHtml(ch.logo)}" alt="" onerror="this.style.display='none';"/>`;
    } else {
      bannerLogo.innerHTML = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="2" y="7" width="20" height="15" rx="2"/><polyline points="17 2 12 7 7 2"/></svg>`;
    }

    currentFilePath = null;
    wakePlayerUi();
    player.loadSource(ch.url, true, ch.name);
  }

  const btnClearSearch = document.getElementById("btn-clear-search");
  searchInput.addEventListener("input", () => {
    renderLimit = 80;
    if (btnClearSearch) {
      btnClearSearch.style.display = searchInput.value ? "flex" : "none";
    }
    renderChannelsGrid();
  });
  if (btnClearSearch) {
    btnClearSearch.addEventListener("click", () => {
      searchInput.value = "";
      btnClearSearch.style.display = "none";
      renderLimit = 80;
      renderChannelsGrid();
      searchInput.focus();
    });
  }

  // ================= OPEN LOCAL VIDEO =================
  btnOpenFile.addEventListener("click", async () => {
    try {
      const res = await fetch("/api/dialog/open-file");
      const data = await res.json();
      if (data.path) {
        playLocalFile(data.path);
      }
    } catch (err) {
      console.error(err);
    }
  });

  function playLocalFile(filePath) {
    currentFilePath = filePath;
    activeChannelIndex = -1;
    document.querySelectorAll(".channel-card").forEach((c) => c.classList.remove("active"));

    const fileName = filePath.split(/[\\/]/).pop();
    nowPlayingBanner.style.display = "flex";
    bannerTitle.textContent = fileName;
    bannerCountry.textContent = "Local";
    bannerCategory.textContent = "File";
    bannerLogo.innerHTML = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><polygon points="23 7 16 12 23 17 23 7"/><rect x="1" y="5" width="15" height="14" rx="2"/></svg>`;

    const streamUrl = `/api/media/stream?path=${encodeURIComponent(filePath)}`;
    player.loadSource(streamUrl, false, fileName);

    checkFileHealth(filePath);
  }

  // ================= VIDEO DOCTOR & REPAIR =================
  const repairDropzone = document.getElementById("repair-dropzone");
  const repairReport = document.getElementById("repair-report");
  const repairProgress = document.getElementById("repair-progress");

  async function checkFileHealth(filePath) {
    try {
      const res = await fetch(`/api/media/diagnose?path=${encodeURIComponent(filePath)}`);
      const data = await res.json();
      if (!data.healthy && data.corruptions_found.length > 0) {
        showRepairBanner(filePath, data.corruptions_found[0]);
      }
    } catch (e) {}
  }

  function showRepairBanner(filePath, issueText) {
    const existing = document.getElementById("repair-notification");
    if (existing) existing.remove();

    const banner = document.createElement("div");
    banner.id = "repair-notification";
    banner.className = "repair-notification";

    banner.innerHTML = `
      <div>
        <span>Media issue detected: ${escapeHtml(issueText)}</span>
      </div>
      <div class="state-actions">
        <button id="banner-fix-btn" class="btn-primary" type="button">Open Video Doctor</button>
        <button id="banner-close-btn" class="icon-btn" type="button" aria-label="Dismiss">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
        </button>
      </div>
    `;

    document.querySelector(".video-wrapper").appendChild(banner);

    document.getElementById("banner-fix-btn").addEventListener("click", () => {
      banner.remove();
      switchView("repair");
      runFileDiagnosis(filePath);
    });

    document.getElementById("banner-close-btn").addEventListener("click", () => banner.remove());
  }

  async function runFileDiagnosis(filePath) {
    repairDropzone.style.display = "none";
    repairReport.style.display = "flex";
    repairReport.innerHTML = `<div style="text-align:center; padding:24px; color:var(--text-secondary);">Analyzing container structure and streams</div>`;

    try {
      const res = await fetch(`/api/media/diagnose?path=${encodeURIComponent(filePath)}`);
      const data = await res.json();
      renderDiagnosisReport(data, filePath);
    } catch (err) {
      repairReport.innerHTML = `<div style="color:var(--negative)">Diagnosis error: ${escapeHtml(err.message)}</div>`;
    }
  }

  function renderDiagnosisReport(data, filePath) {
    const isHealthy = data.healthy;
    const sizeMb = (data.file_size / (1024 * 1024)).toFixed(2);

    let streamsHtml = "";
    (data.streams || []).forEach((s) => {
      streamsHtml += `<span class="stream-chip">#${escapeHtml(s.index)} ${escapeHtml(s.type)} / ${escapeHtml(s.codec)}${s.resolution ? ` (${escapeHtml(s.resolution)})` : ""}</span>`;
    });

    let issuesHtml = "";
    if (data.corruptions_found && data.corruptions_found.length > 0) {
      issuesHtml = `
        <div class="issues-box">
          <div>Detected issues</div>
          <ul>
            ${data.corruptions_found.map((c) => `<li>${escapeHtml(c)}</li>`).join("")}
          </ul>
        </div>
      `;
    }

    repairReport.innerHTML = `
      <div class="diag-header">
        <div>
          <div class="diag-filename">${escapeHtml(data.file_name)}</div>
          <div class="diag-meta">${sizeMb} MB · ${escapeHtml(data.format_detected)}</div>
        </div>
        <div class="status-tag ${isHealthy ? "ok" : "bad"}">
          ${isHealthy ? "Healthy" : "Corrupted"}
        </div>
      </div>

      <div>
        <div style="font-size:12px; color:var(--text-muted); margin-bottom:8px;">Streams</div>
        <div>${streamsHtml || "<span style='font-size:12px; color:var(--text-muted);'>No readable stream headers</span>"}</div>
      </div>

      ${issuesHtml}

      <div class="repair-actions">
        <button id="exec-fast-repair" class="btn-primary" type="button">Fast re-index (lossless)</button>
        <button id="exec-deep-repair" class="btn-secondary" type="button">Deep transcode</button>
        <button id="btn-analyze-another" class="btn-secondary" type="button">Choose another file</button>
      </div>
    `;

    document.getElementById("btn-analyze-another").addEventListener("click", () => {
      repairReport.style.display = "none";
      repairProgress.style.display = "none";
      repairDropzone.style.display = "flex";
    });

    document.getElementById("exec-fast-repair").addEventListener("click", () => executeRepair(filePath, "fast"));
    document.getElementById("exec-deep-repair").addEventListener("click", () => executeRepair(filePath, "deep"));
  }

  async function executeRepair(filePath, mode) {
    repairProgress.style.display = "block";
    repairProgress.innerHTML = `
      <div class="diagnostic-card" style="align-items:center; text-align:center; padding:24px;">
        <div class="tv-spinner"></div>
        <div class="diag-filename">Repairing (${escapeHtml(mode)})</div>
        <div class="state-sub">Rebuilding headers, timestamps, and stream indexes.</div>
      </div>
    `;

    try {
      const res = await fetch("/api/media/repair", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ file_path: filePath, mode: mode })
      });
      const data = await res.json();
      if (data.success) {
        repairProgress.innerHTML = `
          <div class="diagnostic-card">
            <div class="status-tag ok" style="align-self:flex-start;">Repaired</div>
            <div style="font-size:13px; color:var(--text-secondary);">Saved to <code style="font-family:var(--font-mono); color:var(--text-primary);">${escapeHtml(data.output_file)}</code></div>
            <div>
              <button id="play-repaired-btn" class="btn-primary" type="button">Play repaired file</button>
            </div>
          </div>
        `;
        document.getElementById("play-repaired-btn").addEventListener("click", () => {
          switchView("guide");
          playLocalFile(data.output_file);
        });
      } else {
        repairProgress.innerHTML = `<div class="diagnostic-card" style="color:var(--negative);">${escapeHtml(data.error)}</div>`;
      }
    } catch (err) {
      repairProgress.innerHTML = `<div class="diagnostic-card" style="color:var(--negative);">Error: ${escapeHtml(err.message)}</div>`;
    }
  }

  repairDropzone.addEventListener("click", async () => {
    try {
      const res = await fetch("/api/dialog/open-file");
      const data = await res.json();
      if (data.path) {
        runFileDiagnosis(data.path);
      }
    } catch (e) {}
  });

  // ================= MODAL BINDINGS =================
  btnImportM3u.addEventListener("click", () => m3uModal.classList.add("visible"));
  btnCloseM3u.addEventListener("click", () => m3uModal.classList.remove("visible"));
  btnSubmitM3u.addEventListener("click", async () => {
    const url = document.getElementById("m3u-url-input").value.trim();
    const raw = document.getElementById("m3u-raw-input").value.trim();
    if (!url && !raw) return;
    try {
      const res = await fetch("/api/channels/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: url || null, raw_content: raw || null })
      });
      const data = await res.json();
      showToast(`Imported ${data.channels_added} channels`, "success");
      m3uModal.classList.remove("visible");
      loadChannels();
    } catch (err) {
      showToast(`Import error: ${err.message}`, "error");
    }
  });

  // Auto-stop local server when the desktop window (127.0.0.1 / localhost) is closed via X
  const isLocalHost = ["127.0.0.1", "localhost"].includes(window.location.hostname);
  if (isLocalHost) {
    fetch("/api/app/ping", { method: "POST" }).catch(() => {});
    window.addEventListener("pagehide", () => {
      if (navigator.sendBeacon) {
        navigator.sendBeacon("/api/app/window-closed");
      }
    });
  }

  // Initial load
  loadNetworkInfo();
  loadChannels();
});
