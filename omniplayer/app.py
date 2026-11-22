import os
import sys
import threading
import time
import webbrowser
import subprocess
import uvicorn
from fastapi.staticfiles import StaticFiles

# Add omniplayer root to Python path
CURRENT_DIR = os.path.dirname(os.path.abspath(__file__))
if CURRENT_DIR not in sys.path:
    sys.path.insert(0, CURRENT_DIR)

LOG_FILE = os.path.join(CURRENT_DIR, "app.log")
def log(msg):
    try:
        with open(LOG_FILE, "a", encoding="utf-8") as f:
            f.write(f"[{time.strftime('%Y-%m-%d %H:%M:%S')}] {msg}\n")
            f.flush()
    except Exception:
        pass

log("OmniPlayer app.py loaded")

from core.stream_server import app, repair_engine

# Mount static frontend
STATIC_DIR = os.path.join(CURRENT_DIR, "static")
os.makedirs(STATIC_DIR, exist_ok=True)
app.mount("/", StaticFiles(directory=STATIC_DIR, html=True), name="static")

HOST = "0.0.0.0"

def find_available_port(start_port=8765):
    import socket
    for p in range(start_port, start_port + 20):
        try:
            s = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
            s.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
            s.bind((HOST, p))
            s.close()
            return p
        except Exception:
            continue
    return start_port

PORT = find_available_port(8765)

def get_lan_ip():
    import socket
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.connect(('8.8.8.8', 80))
        ip = s.getsockname()[0]
        s.close()
        return ip
    except Exception:
        return "127.0.0.1"

LOCAL_IP = get_lan_ip()
URL = f"http://127.0.0.1:{PORT}"
LAN_URL = f"http://{LOCAL_IP}:{PORT}"

def launch_app_window(url):
    log(f"launch_app_window called for URL: {url}")
    candidates = [
        r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe",
        r"C:\Program Files\Microsoft\Edge\Application\msedge.exe",
        r"C:\Program Files\Google\Chrome\Application\chrome.exe",
        r"C:\Program Files (x86)\Google\Chrome\Application\chrome.exe",
    ]
    browser_bin = next((p for p in candidates if os.path.isfile(p)), None)
    log(f"Selected browser: {browser_bin}")

    if browser_bin and "--browser" not in sys.argv:
        profile_dir = os.path.join(os.environ.get("TEMP", "."), "omniplayer_app_profile")
        os.makedirs(profile_dir, exist_ok=True)
        cmd = [
            browser_bin,
            f"--app={url}",
            f"--user-data-dir={profile_dir}",
            "--window-size=1280,820",
            "--disable-features=Translate",
            "--app-auto-launched"
        ]
        try:
            log(f"Spawning app window: {' '.join(cmd)}")
            subprocess.Popen(cmd)
            log("App window process spawned successfully.")
            return
        except Exception as e:
            log(f"App window spawn failed: {e}")

    log("Opening in default browser fallback...")
    webbrowser.open(url)

def main():
    log(f"main() started. Serving on PORT={PORT}")
    print("=" * 60)
    print(" OmniPlayer - Universal Media, Live TV & Repair Player")
    print("=" * 60)
    print(f"[*] Initializing core services...")
    print(f"[*] FFmpeg status: {'Available (' + repair_engine.ffmpeg_bin + ')' if repair_engine.ffmpeg_bin else 'Searching...'}")
    print(f"[*] Local PC Player : {URL}")
    print(f"[*] Smart TV URL    : {LAN_URL}")
    print(f"    (Open the web browser on your Smart TV / Firestick and visit the link above!)")

    # Launch desktop app window in a brief delayed thread once server is ready
    def delayed_open():
        time.sleep(1.2)
        launch_app_window(URL)

    threading.Thread(target=delayed_open, daemon=True).start()

    # Run Uvicorn directly on main thread
    log("Starting Uvicorn server on main thread...")
    try:
        uvicorn.run(app, host=HOST, port=PORT, log_level="warning")
    except Exception as e:
        log(f"Uvicorn fatal error: {e}")
        print(f"[!] Server error: {e}")

if __name__ == "__main__":
    main()
