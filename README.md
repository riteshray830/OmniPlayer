# 📺 OmniPlayer — Universal Multimedia, Live TV & Video Diagnostics Hub

OmniPlayer is an open-source multimedia player, IPTV stream manager, and video repair center designed for desktop and Smart TV environments.

## 🌟 Key Features

### 📡 1. Live TV & IPTV Manager
- **Categorized Streaming Channels:** News, Entertainment, Movies, Music, Kids & Animation, Sports, and Science feeds.
- **High-Speed CORS Relay:** Direct streaming with automated fallback to internal proxy to bypass restrictive CORS policies.
- **Adaptive Bitrate Streaming:** Powered by HLS.js for low-latency playback.

### 🛠️ 2. Media Diagnostics & Repair Tool ("Video Doctor")
- **Container Diagnostics:** Detects corrupt or displaced header atoms (`moov` atom) in MP4 and MOV files.
- **Automated Re-indexing:** Corrects broken frame indexes and timestamp metadata.
- **Stream Recovery:** Extracts and packages valid video bitstreams from damaged media containers.

### 📺 3. Smart TV & Remote Optimized Interface
- **D-Pad / Remote Navigation:** Designed for arrow keys and standard TV remote controls.
- **Theater Mode:** Full-viewport immersive interface for large displays.
- **Responsive Theme:** Clean, dark glassmorphic design with visual badges and country indicators.

### 📱 4. Multi-Platform Support
- **Desktop Application:** Standalone window running locally on Windows.
- **Local Network Streaming:** Casts to any Smart TV or streaming device on the local network via web browser.
- **Android TV Support:** Android TV application codebase included.

---

## 📂 Project Structure

```text
OmniPlayer/
├── Launch OmniPlayer.bat      # One-click Windows launcher
├── Launch OmniPlayer.vbs      # Silent launcher without command prompt popup
├── Stop OmniPlayer.bat        # Process termination script
├── OmniPlayer-TV.apk          # Pre-built Android TV package
├── omniplayer/                # Python backend & web application
│   ├── app.py                 # Application server & launcher
│   ├── requirements.txt       # Python dependencies
│   ├── core/                  # Streaming proxy, repair engine & channel management
│   └── static/                # HTML5 player, CSS styles & JavaScript engine
└── omniplayer_tv/             # Flutter Android TV source code
```

---

## 🚀 Getting Started

### Prerequisites
- Python 3.10+
- (Optional) FFmpeg installed and available on PATH for advanced video repair

### Running Locally
```bash
cd omniplayer
pip install -r requirements.txt
python app.py
```
Open `http://127.0.0.1:8765` in your browser.

---

## 📜 License
Distributed under the MIT License.
