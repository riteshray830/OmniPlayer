import os
import mimetypes
from typing import Optional
from fastapi import FastAPI, Request, HTTPException, Query
from fastapi.responses import Response, StreamingResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

from .repair_engine import VideoRepairEngine
from .iptv_manager import IPTVManager

app = FastAPI(title="OmniPlayer Media & Repair Engine")

# CORS middleware for local frontend connectivity
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

repair_engine = VideoRepairEngine()
iptv_manager = IPTVManager()

class ImportM3URequest(BaseModel):
    url: Optional[str] = None
    raw_content: Optional[str] = None

class AddChannelRequest(BaseModel):
    name: str
    url: str
    group: Optional[str] = "Custom"
    logo: Optional[str] = ""

class RepairRequest(BaseModel):
    file_path: str
    mode: Optional[str] = "auto"
    output_path: Optional[str] = None


def get_lan_ip() -> str:
    """Detects the host's active LAN IPv4 address for Smart TV access."""
    import socket
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.connect(("8.8.8.8", 80))
        ip = s.getsockname()[0]
        s.close()
        return ip
    except Exception:
        return "127.0.0.1"


@app.get("/api/health")
def health_check():
    return {
        "status": "online",
        "ffmpeg_available": bool(repair_engine.ffmpeg_bin and os.path.isfile(repair_engine.ffmpeg_bin)),
        "ffmpeg_path": repair_engine.ffmpeg_bin
    }


@app.get("/api/network")
def get_network_info(request: Request):
    """Returns the live LAN URL and port for connecting Smart TVs on the same Wi-Fi."""
    lan_ip = get_lan_ip()
    port = request.url.port or int(os.environ.get("OMNIPLAYER_PORT", 8765))
    return {
        "lan_ip": lan_ip,
        "port": port,
        "lan_url": f"http://{lan_ip}:{port}",
        "local_url": f"http://127.0.0.1:{port}",
    }


@app.get("/api/network/qr")
def get_network_qr(request: Request):
    """Returns an offline-generated SVG QR code for the Smart TV LAN URL."""
    from .qr_svg import generate_qr_svg
    lan_ip = get_lan_ip()
    port = request.url.port or int(os.environ.get("OMNIPLAYER_PORT", 8765))
    lan_url = f"http://{lan_ip}:{port}"
    svg = generate_qr_svg(lan_url)
    return Response(content=svg, media_type="image/svg+xml", headers={"Cache-Control": "no-store"})

_shutdown_lock = None
_shutdown_timer = None


def _cancel_pending_shutdown():
    global _shutdown_timer
    if _shutdown_timer is not None:
        _shutdown_timer.cancel()
        _shutdown_timer = None


@app.post("/api/app/ping")
def app_ping():
    """Cancels any pending auto-shutdown (e.g. after a page refresh)."""
    _cancel_pending_shutdown()
    return {"status": "alive"}


@app.post("/api/app/window-closed")
def app_window_closed():
    """Schedules server shutdown shortly after the local app window closes."""
    import threading
    global _shutdown_timer
    _cancel_pending_shutdown()
    _shutdown_timer = threading.Timer(2.5, lambda: os._exit(0))
    _shutdown_timer.daemon = True
    _shutdown_timer.start()
    return {"success": True, "message": "Shutdown scheduled"}


@app.post("/api/app/quit")
def quit_app():
    """Cleanly terminates the OmniPlayer background server."""
    import time
    import threading
    _cancel_pending_shutdown()
    def delayed_exit():
        time.sleep(0.4)
        os._exit(0)
    threading.Thread(target=delayed_exit, daemon=True).start()
    return {"success": True, "message": "OmniPlayer shutting down"}


# ==================== IPTV ENDPOINTS ====================

@app.get("/api/channels")
def get_channels(group: Optional[str] = None, q: Optional[str] = None, kids: bool = False):
    return {
        "categories": iptv_manager.get_categories(),
        "channels": iptv_manager.get_channels(group=group, search=q, kids_only=kids)
    }

@app.post("/api/channels/load-github-repo")
def load_github_repo(preset: str = Query("freetv")):
    """Loads curated global channels from Free-TV or IPTV-ORG."""
    url_map = {
        "freetv": "https://raw.githubusercontent.com/Free-TV/IPTV/master/playlist.m3u8",
        "iptv_org_kids": "https://iptv-org.github.io/iptv/categories/kids.m3u",
        "iptv_org_animation": "https://iptv-org.github.io/iptv/categories/animation.m3u",
        "iptv_org_india": "https://iptv-org.github.io/iptv/countries/in.m3u",
    }
    target_url = url_map.get(preset, url_map["freetv"])
    count = iptv_manager.import_playlist_from_url(target_url)
    return {"success": True, "channels_added": count, "preset": preset}

@app.post("/api/channels/import")
def import_playlist(req: ImportM3URequest):
    if req.url:
        try:
            count = iptv_manager.import_playlist_from_url(req.url)
            return {"success": True, "channels_added": count}
        except Exception as e:
            raise HTTPException(status_code=400, detail=str(e))
    elif req.raw_content:
        parsed = iptv_manager.parse_m3u(req.raw_content, source_name="Pasted M3U")
        existing_urls = {c["url"] for c in iptv_manager.channels}
        added = 0
        for ch in parsed:
            if ch["url"] not in existing_urls:
                iptv_manager.channels.append(ch)
                existing_urls.add(ch["url"])
                added += 1
        iptv_manager._save_channels()
        return {"success": True, "channels_added": added}
    raise HTTPException(status_code=400, detail="Provide either url or raw_content")

@app.post("/api/channels/add")
def add_custom_channel(req: AddChannelRequest):
    ch = iptv_manager.add_custom_channel(name=req.name, url=req.url, group=req.group or "Custom", logo=req.logo or "")
    return {"success": True, "channel": ch}


# ==================== REPAIR & DIAGNOSTICS ====================

@app.get("/api/media/diagnose")
def diagnose_media(path: str = Query(...)):
    if not os.path.isfile(path):
        raise HTTPException(status_code=404, detail="File not found")
    result = repair_engine.diagnose_file(path)
    return result

@app.post("/api/media/repair")
def repair_media(req: RepairRequest):
    if not os.path.isfile(req.file_path):
        raise HTTPException(status_code=404, detail="Source file not found")
    
    out_path = req.output_path
    if not out_path:
        base, ext = os.path.splitext(req.file_path)
        out_path = f"{base}_repaired.mp4"

    result = repair_engine.repair(req.file_path, out_path, mode=req.mode or "auto")
    return result


# ==================== STREAMING & BYTE-RANGE SERVER ====================

def send_file_partial(path: str, range_header: Optional[str]):
    """
    Implements HTTP 206 Partial Content Range streaming.
    Essential for video players to seek instantly to any timestamp.
    """
    file_size = os.path.getsize(path)
    content_type, _ = mimetypes.guess_type(path)
    if not content_type:
        content_type = "video/mp4"

    if not range_header:
        def full_file_stream():
            with open(path, "rb") as f:
                while chunk := f.read(1024 * 1024):
                    yield chunk
        return StreamingResponse(
            full_file_stream(),
            media_type=content_type,
            headers={
                "Accept-Ranges": "bytes",
                "Content-Length": str(file_size),
            }
        )

    # Parse Range: bytes=start-end
    try:
        bytes_part = range_header.replace("bytes=", "").strip()
        start_str, end_str = bytes_part.split("-")
        start = int(start_str) if start_str else 0
        end = int(end_str) if end_str else file_size - 1
    except Exception:
        start = 0
        end = file_size - 1

    if start >= file_size:
        return Response(status_code=416, headers={"Content-Range": f"bytes */{file_size}"})

    end = min(end, file_size - 1)
    chunk_size = (end - start) + 1

    def partial_stream():
        with open(path, "rb") as f:
            f.seek(start)
            bytes_left = chunk_size
            while bytes_left > 0:
                read_size = min(1024 * 1024, bytes_left)
                data = f.read(read_size)
                if not data:
                    break
                bytes_left -= len(data)
                yield data

    headers = {
        "Content-Range": f"bytes {start}-{end}/{file_size}",
        "Accept-Ranges": "bytes",
        "Content-Length": str(chunk_size),
        "Content-Type": content_type,
    }
    return StreamingResponse(partial_stream(), status_code=206, headers=headers)

@app.get("/api/media/stream")
def stream_local_media(request: Request, path: str = Query(...)):
    if not os.path.isfile(path):
        raise HTTPException(status_code=404, detail="Media file not found")
    range_header = request.headers.get("range")
    return send_file_partial(path, range_header)

@app.get("/api/dialog/open-file")
def open_file_dialog():
    """Triggers native Windows file dialog if pywebview or tkinter is available."""
    try:
        import tkinter as tk
        from tkinter import filedialog
        root = tk.Tk()
        root.withdraw()
        root.attributes("-topmost", True)
        file_path = filedialog.askopenfilename(
            title="Select Video File",
            filetypes=[
                ("All Supported Media", "*.mp4 *.mkv *.avi *.mov *.webm *.ts *.flv *.mp3 *.m4a"),
                ("Video Files", "*.mp4 *.mkv *.avi *.mov *.webm *.ts *.flv"),
                ("All Files", "*.*")
            ]
        )
        root.destroy()
        return {"path": file_path if file_path else None}
    except Exception as e:
        return {"path": None, "error": str(e)}


# ==================== LIVE STREAM PROXY / CORS RELAY ====================

import httpx
import urllib.parse
import re

BROWSER_HEADERS = {
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36",
    "Accept": "*/*",
    "Accept-Language": "en-US,en;q=0.9",
    "Sec-Fetch-Mode": "cors",
    "Sec-Fetch-Site": "cross-site",
}

VLC_HEADERS = {
    "User-Agent": "VLC/3.0.18 LibVLC/3.0.18",
    "Accept": "*/*",
}

def rewrite_m3u8(content: str, base_url: str, proxy_endpoint: str = "/api/proxy/live") -> str:
    content = content.lstrip("\ufeff")
    new_lines = []
    lines = content.splitlines()
    for line in lines:
        stripped = line.strip()
        if not stripped:
            continue
        if stripped.startswith("#"):
            if "URI=" in stripped:
                def replace_uri(match):
                    quote = match.group(1)
                    target_url = match.group(2)
                    abs_url = urllib.parse.urljoin(base_url, target_url)
                    encoded = urllib.parse.quote(abs_url, safe='')
                    return f'URI={quote}{proxy_endpoint}?url={encoded}{quote}'
                stripped = re.sub(r'URI=(["\'])([^"\']+)\1', replace_uri, stripped)
            new_lines.append(stripped)
        else:
            abs_url = urllib.parse.urljoin(base_url, stripped)
            encoded = urllib.parse.quote(abs_url, safe='')
            new_lines.append(f"{proxy_endpoint}?url={encoded}")
    return "\n".join(new_lines)

@app.options("/api/proxy/live")
@app.options("/api/proxy/live.m3u8")
def proxy_live_stream_options():
    return Response(
        status_code=200,
        headers={
            "Access-Control-Allow-Origin": "*",
            "Access-Control-Allow-Methods": "GET, HEAD, OPTIONS",
            "Access-Control-Allow-Headers": "*",
        }
    )

@app.get("/api/proxy/live.m3u8")
async def proxy_live_stream_m3u8(url: str = Query(...)):
    return await proxy_live_stream(url)

@app.get("/api/proxy/live")
async def proxy_live_stream(url: str = Query(...)):
    """
    Proxies live streams and segments, bypassing browser CORS restrictions,
    spoofing valid streaming headers, and rewriting M3U8 URLs.
    Includes smart fallback to VLC User-Agent for streams that block web browsers.
    """
    try:
        decoded_url = urllib.parse.unquote(url)
        parsed = urllib.parse.urlparse(decoded_url)

        headers = dict(BROWSER_HEADERS)
        if parsed.scheme and parsed.netloc:
            headers["Referer"] = f"{parsed.scheme}://{parsed.netloc}/"
            headers["Origin"] = f"{parsed.scheme}://{parsed.netloc}"

        async with httpx.AsyncClient(timeout=12.0, follow_redirects=True, verify=False) as client:
            resp = await client.get(decoded_url, headers=headers)
            
            # Smart fallback: if web user-agent gets 401 or 403, retry with VLC User-Agent
            if resp.status_code in (401, 403):
                vlc_h = dict(VLC_HEADERS)
                if parsed.scheme and parsed.netloc:
                    vlc_h["Referer"] = f"{parsed.scheme}://{parsed.netloc}/"
                retry_resp = await client.get(decoded_url, headers=vlc_h)
                if retry_resp.status_code < 400:
                    resp = retry_resp

            if resp.status_code >= 400:
                raise HTTPException(status_code=resp.status_code, detail=f"Remote stream returned HTTP {resp.status_code}")

            # Strictly identify M3U8 text manifests by checking content magic bytes or content-type
            content_sample = resp.content[:512] if resp.content else b""
            resp_ct = resp.headers.get("content-type", "").lower()
            is_m3u8 = (
                b"#EXTM3U" in content_sample
                or b"#EXT-X-" in content_sample
                or "mpegurl" in resp_ct
            )

            if is_m3u8:
                try:
                    text_content = resp.text
                except Exception:
                    text_content = resp.content.decode("utf-8", errors="ignore")

                rewritten = rewrite_m3u8(text_content, str(resp.url))
                return Response(
                    content=rewritten,
                    media_type="application/vnd.apple.mpegurl",
                    headers={
                        "Access-Control-Allow-Origin": "*",
                        "Access-Control-Allow-Methods": "GET, HEAD, OPTIONS",
                        "Cache-Control": "no-cache, no-store, must-revalidate",
                    }
                )

            # Untouched raw binary media chunk (.ts, .m4s, .mp4, audio)
            content_type = resp.headers.get("content-type", "video/MP2T")
            return Response(
                content=resp.content,
                media_type=content_type,
                headers={
                    "Access-Control-Allow-Origin": "*",
                    "Access-Control-Allow-Methods": "GET, HEAD, OPTIONS",
                    "Cache-Control": "public, max-age=3600",
                }
            )
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=502, detail=f"Proxy error: {str(e)}")
