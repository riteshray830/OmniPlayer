document.addEventListener("DOMContentLoaded", () => {
  const videoEl = document.getElementById("main-video");
  const player = new VideoEngine(videoEl);

  // App State
  let channelsData = [];
  let displayedChannels = [];
  let currentGroup = "All";
  let activeChannelIndex = -1;
  let currentFilePath = null;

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
  if (btnCopyIp) {
    btnCopyIp.addEventListener("click", () => {
      const urlText = document.getElementById("settings-lan-url").innerText;
      navigator.clipboard.writeText(urlText).then(() => {
        btnCopyIp.innerText = "Copied!";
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
        alert(`Success! Loaded ${data.channels_added} channels from Free-TV.`);
        await loadChannels();
      } catch (e) {
        alert("Failed to load: " + e.message);
      } finally {
        btnLoadFreeTv.innerText = "Load Free-TV Worldwide HD Channels (1,000+)";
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
        alert(`Success! Synced ${data.channels_added} channels from India repository.`);
        await loadChannels();
      } catch (e) {
        alert("Failed to load: " + e.message);
      } finally {
        btnLoadAllIndia.innerText = "Sync Full India Repository (870+ Channels)";
      }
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
      playBtn.innerHTML = `<svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="4" width="4" height="16"/><rect x="14" y="4" width="4" height="16"/></svg>`;
      emptyState.style.display = "none";
      if (playerLoadingState) playerLoadingState.style.display = "none";
      if (playerErrorState) playerErrorState.style.display = "none";
    } else {
      playBtn.innerHTML = `<svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor"><polygon points="5 3 19 12 5 21 5 3"/></svg>`;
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
      if (errorChannelName) errorChannelName.textContent = `${chName} is Offline`;
      bannerCountry.textContent = "⚠️ Stream Offline";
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
    }
  });

  // ================= LOAD & RENDER CHANNELS =================
  async function loadChannels() {
    try {
      const res = await fetch("/api/channels");
      const data = await res.json();
      channelsData = data.channels || [];
      renderCategories(data.categories || ["All"]);
      renderChannelsGrid();
    } catch (err) {
      console.error("Failed to load channels:", err);
    }
  }

  function renderCategories(categories) {
    categoriesScroll.innerHTML = "";
    categories.forEach((cat) => {
      const chip = document.createElement("div");
      chip.tabIndex = 0;
      chip.className = `cat-chip ${cat.toLowerCase() === currentGroup.toLowerCase() ? "active" : ""}`;
      
      let count = "";
      if (cat === "All") {
        count = ` (${channelsData.length})`;
      } else {
        const cLen = channelsData.filter(ch => ch.group.toLowerCase() === cat.toLowerCase()).length;
        count = ` (${cLen})`;
      }
      chip.textContent = cat + count;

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
      const matchGroup = currentGroup === "All" || ch.group.toLowerCase() === currentGroup.toLowerCase();
      const matchQuery = !query || ch.name.toLowerCase().includes(query) || ch.group.toLowerCase().includes(query) || (ch.country && ch.country.toLowerCase().includes(query));
      return matchGroup && matchQuery;
    });

    if (displayedChannels.length === 0) {
      channelsGrid.innerHTML = `
        <div style="grid-column: 1/-1; text-align:center; padding: 40px; color: var(--text-muted);">
          <div style="font-size:36px; margin-bottom:10px;">🔍</div>
          <strong>No channels found</strong>
          <p style="font-size:13px; margin-top:4px;">Try selecting another category or clear search</p>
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

      const initials = (ch.name || "TV").substring(0, 2).toUpperCase();
      let logoImg;
      if (ch.logo && ch.logo.startsWith("http")) {
        logoImg = `<img src="${ch.logo}" alt="${ch.name}" onerror="this.style.display='none'; this.nextElementSibling.style.display='flex';" />
                   <div class="card-logo-fallback" style="display:none;">${initials}</div>`;
      } else {
        logoImg = `<div class="card-logo-fallback">${initials}</div>`;
      }

      const countryLabel = ch.country || "🇮🇳 India";

      // Card structure with prominent Channel Name and Country
      card.innerHTML = `
        <div class="card-thumb">
          ${logoImg}
          <div class="card-badge-live">LIVE</div>
        </div>
        <div class="card-details">
          <div class="card-title" title="${ch.name}">${ch.name}</div>
          <div class="card-sub-info">
            <span class="card-country">${countryLabel}</span>
            <span class="card-category">${ch.group}</span>
          </div>
        </div>
      `;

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
      loadMoreContainer.style.cssText = "grid-column: 1/-1; display:flex; justify-content:center; padding: 20px 0;";
      const loadMoreBtn = document.createElement("button");
      loadMoreBtn.className = "btn-action";
      loadMoreBtn.style.padding = "12px 28px";
      loadMoreBtn.style.fontSize = "14px";
      const remaining = displayedChannels.length - renderLimit;
      loadMoreBtn.innerText = `+ Load More Channels (${remaining} more)`;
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
    bannerCountry.textContent = ch.country || "🇮🇳 India";
    bannerCategory.textContent = ch.group;
    if (ch.logo && ch.logo.startsWith("http")) {
      bannerLogo.innerHTML = `<img src="${ch.logo}" alt="" onerror="this.onerror=null; this.src='https://placehold.co/80x80/1c2230/ffffff?text=TV';"/>`;
    } else {
      bannerLogo.innerHTML = `<span style="font-size:20px;">📺</span>`;
    }

    currentFilePath = null;
    player.loadSource(ch.url, true, ch.name);
  }

  searchInput.addEventListener("input", () => {
    renderLimit = 80;
    renderChannelsGrid();
  });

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
    bannerCountry.textContent = "📁 Local";
    bannerCategory.textContent = "Video File";
    bannerLogo.innerHTML = `<span style="font-size:20px;">🎬</span>`;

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
    banner.style.cssText = `
      position: absolute;
      top: 60px;
      left: 16px;
      right: 16px;
      background: rgba(239, 68, 68, 0.95);
      backdrop-filter: blur(8px);
      color: #fff;
      padding: 12px 18px;
      border-radius: 10px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      z-index: 50;
      box-shadow: 0 4px 20px rgba(0,0,0,0.6);
    `;

    banner.innerHTML = `
      <div>
        <strong>⚠️ Video Corruption Detected:</strong> ${issueText}
      </div>
      <div style="display: flex; gap: 8px;">
        <button id="banner-fix-btn" style="background:#fff; color:#ef4444; border:none; padding:6px 12px; border-radius:6px; font-weight:700; cursor:pointer;">
          Fix in Video Doctor
        </button>
        <button id="banner-close-btn" style="background:transparent; color:#fff; border:1px solid #fff; padding:6px 10px; border-radius:6px; cursor:pointer;">
          ✕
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
    repairReport.innerHTML = `<div style="text-align:center; padding:30px;"><div class="pulse-dot" style="width:14px; height:14px; margin:0 auto 10px;"></div>Analyzing media structure and bitstream...</div>`;

    try {
      const res = await fetch(`/api/media/diagnose?path=${encodeURIComponent(filePath)}`);
      const data = await res.json();
      renderDiagnosisReport(data, filePath);
    } catch (err) {
      repairReport.innerHTML = `<div style="color:var(--danger)">Diagnosis error: ${err.message}</div>`;
    }
  }

  function renderDiagnosisReport(data, filePath) {
    const isHealthy = data.healthy;
    const sizeMb = (data.file_size / (1024 * 1024)).toFixed(2);

    let streamsHtml = "";
    (data.streams || []).forEach((s) => {
      streamsHtml += `<span style="background:var(--bg-card); padding:4px 8px; border-radius:6px; font-size:12px; margin-right:6px;">
        Stream #${s.index} (${s.type}): ${s.codec} ${s.resolution ? `[${s.resolution}]` : ""}
      </span>`;
    });

    let issuesHtml = "";
    if (data.corruptions_found && data.corruptions_found.length > 0) {
      issuesHtml = `
        <div style="background:rgba(239, 68, 68, 0.1); border-left:3px solid #ef4444; padding:10px 14px; border-radius:4px; font-size:13px; color:#ff9999;">
          <strong>Detected Issues:</strong>
          <ul style="margin: 6px 0 0 18px;">
            ${data.corruptions_found.map((c) => `<li>${c}</li>`).join("")}
          </ul>
        </div>
      `;
    }

    repairReport.innerHTML = `
      <div style="display:flex; justify-content:space-between; align-items:center;">
        <div>
          <h3 style="font-size:18px;">${data.file_name}</h3>
          <div style="font-size:13px; color:var(--text-muted); margin-top:2px;">Size: ${sizeMb} MB | Container: ${data.format_detected}</div>
        </div>
        <div style="padding:4px 10px; border-radius:6px; font-size:12px; font-weight:700; ${isHealthy ? 'background:rgba(16,185,129,0.2); color:#10b981;' : 'background:rgba(239,68,68,0.2); color:#ef4444;'}">
          ${isHealthy ? "✓ Healthy" : "⚠ Damaged / Corrupted"}
        </div>
      </div>

      <div>
        <div style="font-size:13px; color:var(--text-muted); margin-bottom:6px;">Detected Codec Streams:</div>
        <div>${streamsHtml || "<span style='font-size:12px; color:var(--text-muted);'>No standard stream headers readable</span>"}</div>
      </div>

      ${issuesHtml}

      <div style="display:flex; gap:12px; margin-top:10px;">
        <button id="exec-fast-repair" class="btn-action" style="background:var(--accent); flex:1; padding:12px; font-size:14px;">
          ⚡ 1-Click Fast Re-Index & Remux (Lossless)
        </button>
        <button id="exec-deep-repair" class="btn-action" style="background:#4b5563; flex:1; padding:12px; font-size:14px;">
          🛠️ Deep Error-Concealment Transcode
        </button>
      </div>
      <button id="btn-analyze-another" class="btn-action" style="background:transparent; border:1px solid var(--border); margin-top:6px;">
        ← Analyze Another File
      </button>
    `;

    document.getElementById("btn-analyze-another").addEventListener("click", () => {
      repairReport.style.display = "none";
      repairDropzone.style.display = "flex";
    });

    document.getElementById("exec-fast-repair").addEventListener("click", () => executeRepair(filePath, "fast"));
    document.getElementById("exec-deep-repair").addEventListener("click", () => executeRepair(filePath, "deep"));
  }

  async function executeRepair(filePath, mode) {
    repairProgress.style.display = "block";
    repairProgress.innerHTML = `
      <div class="diagnostic-card" style="border-color:var(--accent); text-align:center; padding:24px;">
        <div class="pulse-dot" style="width:12px; height:12px; background:var(--accent); margin:0 auto 10px;"></div>
        <strong style="font-size:15px;">Repairing video with mode [${mode.toUpperCase()}]...</strong>
        <p style="font-size:13px; color:var(--text-muted); margin-top:4px;">Rebuilding missing headers, fixing damaged timestamps, and reconstructing stream indexes...</p>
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
          <div class="diagnostic-card" style="border-color:var(--success);">
            <div style="color:var(--success); font-weight:700; font-size:16px;">✓ Video Repaired Successfully!</div>
            <div style="font-size:13px; color:var(--text-main); margin-top:6px;">Saved to: <code>${data.output_file}</code></div>
            <div style="margin-top:14px;">
              <button id="play-repaired-btn" class="btn-action" style="background:var(--accent); padding:10px 18px; font-size:14px;">
                ▶ Play Repaired Video in TV
              </button>
            </div>
          </div>
        `;
        document.getElementById("play-repaired-btn").addEventListener("click", () => {
          switchView("guide");
          playLocalFile(data.output_file);
        });
      } else {
        repairProgress.innerHTML = `<div class="diagnostic-card" style="border-color:var(--danger); color:var(--danger);">${data.error}</div>`;
      }
    } catch (err) {
      repairProgress.innerHTML = `<div style="color:var(--danger)">Error: ${err.message}</div>`;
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
      alert(`Imported ${data.channels_added} new channels!`);
      m3uModal.classList.remove("visible");
      loadChannels();
    } catch (err) {
      alert(`Error: ${err.message}`);
    }
  });

  // Initial load
  loadChannels();
});
