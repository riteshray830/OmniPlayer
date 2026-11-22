import re
import urllib.request
import json
import os
from typing import List, Dict, Any, Optional

class IPTVManager:
    """
    Manages IPTV playlists, channel categories, stream parsing, and built-in legal channels.
    """

    def __init__(self, storage_path: Optional[str] = None):
        self.storage_path = storage_path or os.path.join(os.path.dirname(__file__), "playlists.json")
        self.channels: List[Dict[str, Any]] = []
        self._last_mtime: float = 0
        self._load_saved_channels()

    def _load_saved_channels(self):
        if os.path.isfile(self.storage_path):
            try:
                mtime = os.path.getmtime(self.storage_path)
                with open(self.storage_path, "r", encoding="utf-8") as f:
                    data = json.load(f)
                    self.channels = data.get("channels", [])
                    self._last_mtime = mtime
            except Exception:
                self.channels = []
        if not self.channels:
            # Fallback to generating curated channels if playlists.json is missing/empty
            from .curate_channels import CURATED_CHANNELS
            self.channels = list(CURATED_CHANNELS)
            self._save_channels()

    def _check_reload(self):
        if os.path.isfile(self.storage_path):
            try:
                mtime = os.path.getmtime(self.storage_path)
                if mtime > self._last_mtime:
                    self._load_saved_channels()
            except Exception:
                pass

    def _save_channels(self):
        try:
            with open(self.storage_path, "w", encoding="utf-8") as f:
                json.dump({"channels": self.channels}, f, indent=2)
            if os.path.isfile(self.storage_path):
                self._last_mtime = os.path.getmtime(self.storage_path)
        except Exception:
            pass

    def get_channels(self, group: Optional[str] = None, search: Optional[str] = None, kids_only: bool = False) -> List[Dict[str, Any]]:
        self._check_reload()
        results = self.channels
        if kids_only:
            # Safe Kids Mode: only Cartoons, Kids, Nature, Space, and Animation
            results = [c for c in results if any(k in c.get("group", "").lower() for k in ["kid", "cartoon", "nature", "animal", "space", "science"])]
        elif group and group.lower() != "all":
            results = [c for c in results if c.get("group", "").lower() == group.lower()]
        
        if search:
            query = search.strip().lower()
            results = [c for c in results if query in c.get("name", "").lower() or query in c.get("group", "").lower()]
        return results

    def get_categories(self) -> List[str]:
        self._check_reload()
        priority_order = [
            "🎬 Movies & TV Shows",
            "🇮🇳 Indian News",
            "🎵 Music & Hits",
            "🇮🇳 Indian Regional",
            "🇮🇳 Indian Entertainment",
            "⚽ Sports & Action",
            "🧸 Kids & Cartoons",
            "🦁 Animals & Nature",
            "🚀 Science & Space",
            "📰 World News",
            "🎭 General Entertainment"
        ]
        groups = set(c.get("group", "General") for c in self.channels)
        ordered = [p for p in priority_order if p in groups]
        others = sorted([g for g in groups if g not in ordered])
        return ["All"] + ordered + others

    def parse_m3u(self, content: str, source_name: str = "Imported") -> List[Dict[str, Any]]:
        parsed_channels = []
        lines = [line.strip() for line in content.splitlines() if line.strip()]

        current_channel = None

        for line in lines:
            if line.startswith("#EXTINF:"):
                logo_match = re.search(r'tvg-logo=["\']([^"\']+)["\']', line, re.IGNORECASE)
                group_match = re.search(r'group-title=["\']([^"\']+)["\']', line, re.IGNORECASE)
                id_match = re.search(r'tvg-id=["\']([^"\']+)["\']', line, re.IGNORECASE)
                name_match = re.search(r'tvg-name=["\']([^"\']+)["\']', line, re.IGNORECASE)

                parts = line.split(",", 1)
                display_name = parts[1].strip() if len(parts) > 1 else "Unknown Channel"
                if not display_name and name_match:
                    display_name = name_match.group(1).strip()

                current_channel = {
                    "id": id_match.group(1) if id_match else f"ch_{len(parsed_channels) + 1}",
                    "name": display_name,
                    "logo": logo_match.group(1) if logo_match else "",
                    "group": group_match.group(1).strip() if group_match else source_name,
                    "url": ""
                }
            elif line.startswith("#"):
                continue
            elif current_channel:
                if line.startswith("http://") or line.startswith("https://") or line.startswith("rtmp://") or line.startswith("rtsp://"):
                    current_channel["url"] = line
                    parsed_channels.append(current_channel)
                    current_channel = None

        return parsed_channels

    def import_playlist_from_url(self, url: str) -> int:
        req = urllib.request.Request(url, headers={"User-Agent": "OmniPlayer/1.0"})
        with urllib.request.urlopen(req, timeout=15) as resp:
            content = resp.read().decode("utf-8", errors="ignore")
        
        new_channels = self.parse_m3u(content, source_name="Web M3U")
        if new_channels:
            existing_urls = {c["url"] for c in self.channels}
            added = 0
            for nc in new_channels:
                if nc["url"] not in existing_urls:
                    self.channels.append(nc)
                    existing_urls.add(nc["url"])
                    added += 1
            self._save_channels()
            return added
        return 0

    def add_custom_channel(self, name: str, url: str, group: str = "Custom", logo: str = "") -> Dict[str, Any]:
        ch = {
            "id": f"custom_{len(self.channels) + 1}",
            "name": name.strip(),
            "url": url.strip(),
            "group": group.strip() or "Custom",
            "logo": logo.strip()
        }
        self.channels.append(ch)
        self._save_channels()
        return ch
