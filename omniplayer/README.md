# OmniPlayer 🎬
### Universal Media Player, Live TV Hub & Video Doctor

OmniPlayer is a VLC-inspired multimedia player that provides:
1. **Universal Playback**: Plays standard video files (`.mp4`, `.mkv`, `.avi`, `.mov`, `.webm`, `.ts`, `.flv`).
2. **Live TV / IPTV**: Built-in support for live HLS streams (`.m3u8`), M3U playlist import, channel search, and category filtering (News, Sports, Movies, Science, etc.).
3. **Video Doctor & Repair Engine**: Detects and fixes corrupted or unplayable media files (e.g., missing `moov` atom headers, broken index tables from interrupted downloads, and bitstream packet corruptions) without quality loss.

---

## 🚀 Quick Start

### 1. Launch OmniPlayer
From the project directory:
```bash
python app.py
```
Or simply double-click **`run.bat`** in Windows Explorer.

* **Native Desktop Window**: Launches automatically using Windows Edge WebView2 (hardware GPU accelerated).
* **Browser Mode**: If you prefer opening in your default browser:
  ```bash
  python app.py --browser
  ```

---

## 🎛️ Keyboard Shortcuts

| Shortcut | Action |
| :--- | :--- |
| `Space` | Play / Pause |
| `←` / `→` | Seek backward / forward 5 seconds |
| `↑` / `↓` | Volume Up / Down (10%) |
| `M` | Mute / Unmute |
| `F` | Fullscreen Toggle |
| `P` | Picture-in-Picture (PiP) Mode |

---

## 🛠️ Video Doctor & File Repair Engine

### How it works:
* **Fast Re-Index & Remux (Lossless)**:
  * Fixes missing index tables (`idx1` in AVI, cue tracks in MKV) and reorganizes PTS/DTS timing.
  * Takes 1-3 seconds and preserves 100% of the original video and audio quality.
* **Deep Error Concealment Transcode**:
  * Recovers files with severe bitstream corruption or missing keyframes by ignoring damaged NAL units and concealing broken macroblocks.
  * Produces a clean, standard H.264/AAC output with `faststart` web-streaming headers.

---

## 📺 Live TV & IPTV Playlists

* **Built-in Legal Public Channels**: Comes preloaded with verified public news, sports, and science feeds (NASA TV, Bloomberg, Euronews, Red Bull TV, France 24, DW, Rakuten Movies, etc.).
* **Import Custom M3U Playlists**:
  * Click **`Import M3U`** in the top bar.
  * Paste any M3U/M3U8 URL (e.g. from GitHub IPTV repositories) or paste raw text.
* **Direct Stream URLs**:
  * Click **`Play URL`** to paste any live `.m3u8` link or HTTP media URL.

---

## 📂 Project Structure

```
omniplayer/
├── app.py                 # Application launcher & server boot
├── run.bat                # Windows 1-click batch launcher
├── requirements.txt       # Dependencies
├── core/
│   ├── repair_engine.py   # Diagnostic & FFmpeg repair pipeline
│   ├── iptv_manager.py    # M3U parser, category organizer, channel storage
│   └── stream_server.py   # FastAPI HTTP 206 range streaming server
├── static/
│   ├── index.html         # Modern dark-mode UI
│   ├── css/style.css      # Polished glassmorphism styles
│   └── js/
│       ├── app.js         # UI controller, API bridge, shortcuts
│       ├── player.js      # Video player engine with Hls.js
│       └── hls.min.js     # Bundled offline HLS streaming library
└── test_media/            # Sample healthy & corrupted test files
```
