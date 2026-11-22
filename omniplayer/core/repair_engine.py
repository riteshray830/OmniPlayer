import os
import sys
import subprocess
import shutil
import json
import struct
from typing import Dict, Any, Optional, Tuple

class VideoRepairEngine:
    """
    Diagnostic and repair engine for corrupted, truncated, or unfinalized media files.
    Supports MP4, MKV, AVI, TS, and MOV containers.
    """

    def __init__(self, ffmpeg_bin: Optional[str] = None):
        self.ffmpeg_bin = ffmpeg_bin or self._find_ffmpeg()
        self.ffprobe_bin = self._find_ffprobe()

    def _find_ffmpeg(self) -> str:
        # Check standard PATH
        found = shutil.which("ffmpeg")
        if found:
            return found
        
        # Check WinGet package directory dynamically
        import glob
        local_app_data = os.environ.get("LOCALAPPDATA", "")
        if local_app_data:
            winget_pattern = os.path.join(local_app_data, "Microsoft", "WinGet", "Packages", "*ffmpeg*", "**", "ffmpeg.exe")
            matches = glob.glob(winget_pattern, recursive=True)
            if matches and os.path.isfile(matches[0]):
                return matches[0]

        candidates = [
            os.path.expandvars(r"%LOCALAPPDATA%\Microsoft\WinGet\Links\ffmpeg.exe"),
            os.path.expandvars(r"%PROGRAMFILES%\ffmpeg\bin\ffmpeg.exe"),
            r"C:\ffmpeg\bin\ffmpeg.exe",
            r"C:\Program Files\ffmpeg\bin\ffmpeg.exe",
        ]
        for c in candidates:
            if os.path.isfile(c):
                return c
        return "ffmpeg"

    def _find_ffprobe(self) -> str:
        found = shutil.which("ffprobe")
        if found:
            return found
        if self.ffmpeg_bin and os.path.isfile(self.ffmpeg_bin):
            dir_name = os.path.dirname(self.ffmpeg_bin)
            probe = os.path.join(dir_name, "ffprobe.exe" if sys.platform == "win32" else "ffprobe")
            if os.path.isfile(probe):
                return probe
        return "ffprobe"

    def diagnose_file(self, file_path: str) -> Dict[str, Any]:
        """
        Runs comprehensive analysis on a file:
        - Physical file integrity & headers
        - MP4 atom box structure (checks for missing moov, truncated mdat)
        - Stream readability via ffprobe
        """
        if not os.path.isfile(file_path):
            return {"healthy": False, "error": "File does not exist", "details": {}}

        file_size = os.path.getsize(file_path)
        if file_size == 0:
            return {"healthy": False, "error": "File is empty (0 bytes)", "details": {}}

        diagnosis = {
            "file_name": os.path.basename(file_path),
            "file_size": file_size,
            "format_detected": "unknown",
            "healthy": False,
            "corruptions_found": [],
            "can_fast_repair": False,
            "can_deep_repair": True,
            "streams": [],
            "duration": None,
        }

        # 1. Inspect raw file header (magic bytes)
        with open(file_path, "rb") as f:
            header_sample = f.read(4096)

        ext = os.path.splitext(file_path)[1].lower()

        # Check MP4 / MOV
        if b"ftyp" in header_sample[:32] or ext in [".mp4", ".m4v", ".mov"]:
            diagnosis["format_detected"] = "mp4/mov"
            mp4_info = self._check_mp4_structure(file_path, file_size)
            if not mp4_info["has_moov"]:
                diagnosis["corruptions_found"].append("Missing 'moov' atom header (Unfinalized recording or incomplete download)")
                diagnosis["can_fast_repair"] = False
            elif not mp4_info["has_mdat"]:
                diagnosis["corruptions_found"].append("Missing 'mdat' media payload")
            else:
                diagnosis["can_fast_repair"] = True

        # Check MKV / WebM
        elif header_sample.startswith(b"\x1a\x45\xdf\xa3") or ext in [".mkv", ".webm"]:
            diagnosis["format_detected"] = "matroska/webm"
            diagnosis["can_fast_repair"] = True

        # Check AVI
        elif header_sample.startswith(b"RIFF") and b"AVI " in header_sample[8:16] or ext == ".avi":
            diagnosis["format_detected"] = "avi"
            if not self._check_avi_index(file_path, file_size):
                diagnosis["corruptions_found"].append("Missing or damaged AVI index table ('idx1' chunk)")
            diagnosis["can_fast_repair"] = True

        # 2. Run ffprobe validation
        probe_result = self._probe_media(file_path)
        if probe_result.get("success"):
            diagnosis["streams"] = probe_result.get("streams", [])
            diagnosis["duration"] = probe_result.get("duration")
            if not diagnosis["corruptions_found"]:
                diagnosis["healthy"] = True
        else:
            diagnosis["corruptions_found"].append(f"Demuxer probe failure: {probe_result.get('error', 'Unable to parse media stream')}")

        return diagnosis

    def _check_mp4_structure(self, file_path: str, file_size: int) -> Dict[str, bool]:
        """Scans MP4 boxes to detect if moov and mdat exist."""
        has_moov = False
        has_mdat = False
        try:
            with open(file_path, "rb") as f:
                pos = 0
                # Scan up to 100 boxes or EOF
                boxes_scanned = 0
                while pos < file_size and boxes_scanned < 100:
                    f.seek(pos)
                    chunk = f.read(8)
                    if len(chunk) < 8:
                        break
                    box_size, box_type = struct.unpack(">I4s", chunk)
                    box_name = box_type.decode("latin1", errors="ignore")
                    if box_name == "moov":
                        has_moov = True
                    elif box_name == "mdat":
                        has_mdat = True

                    if box_size == 1:
                        # 64-bit large size
                        large_chunk = f.read(8)
                        if len(large_chunk) < 8:
                            break
                        box_size = struct.unpack(">Q", large_chunk)[0]
                    elif box_size == 0:
                        # box goes to EOF
                        break
                    elif box_size < 8:
                        break

                    pos += box_size
                    boxes_scanned += 1
        except Exception:
            pass

        return {"has_moov": has_moov, "has_mdat": has_mdat}

    def _check_avi_index(self, file_path: str, file_size: int) -> bool:
        """Checks if AVI contains idx1 chunk near the end of file."""
        try:
            read_len = min(65536, file_size)
            with open(file_path, "rb") as f:
                f.seek(file_size - read_len)
                tail = f.read(read_len)
                return b"idx1" in tail
        except Exception:
            return False

    def _probe_media(self, file_path: str) -> Dict[str, Any]:
        """Probes stream info via ffprobe."""
        try:
            cmd = [
                self.ffprobe_bin,
                "-v", "error",
                "-show_entries", "format=duration:stream=index,codec_name,codec_type,width,height,channels,sample_rate",
                "-of", "json",
                file_path
            ]
            res = subprocess.run(cmd, capture_output=True, text=True, timeout=10)
            if res.returncode == 0:
                data = json.loads(res.stdout)
                streams = []
                for s in data.get("streams", []):
                    streams.append({
                        "index": s.get("index"),
                        "codec": s.get("codec_name"),
                        "type": s.get("codec_type"),
                        "resolution": f"{s.get('width')}x{s.get('height')}" if s.get("width") else None,
                        "audio_channels": s.get("channels")
                    })
                duration = data.get("format", {}).get("duration")
                return {"success": True, "streams": streams, "duration": duration}
            else:
                return {"success": False, "error": res.stderr.strip() or "ffprobe failed"}
        except Exception as e:
            return {"success": False, "error": str(e)}

    def repair(self, input_file: str, output_file: str, mode: str = "auto") -> Dict[str, Any]:
        """
        Executes repair pipeline on a damaged media file:
        - mode 'fast': Re-indexes, regenerates PTS/DTS, ignores non-fatal errors without re-encoding.
        - mode 'deep': Recovers frames using aggressive error concealment and transcodes to standard H.264/AAC.
        - mode 'auto': Tries fast remux first; if it produces an invalid output, falls back to deep transcode.
        """
        if not os.path.isfile(input_file):
            return {"success": False, "error": "Input file not found"}

        os.makedirs(os.path.dirname(os.path.abspath(output_file)), exist_ok=True)

        if mode in ("fast", "auto"):
            fast_res = self._fast_remux_repair(input_file, output_file)
            if fast_res["success"] or mode == "fast":
                return fast_res

        # Fallback to deep repair
        return self._deep_transcode_repair(input_file, output_file)

    def _fast_remux_repair(self, input_file: str, output_file: str) -> Dict[str, Any]:
        """
        Fast container repair without re-encoding:
        Uses -err_detect ignore_err -fflags +genpts+igndts+discardcorrupt
        """
        temp_out = output_file + ".temp.mp4"
        try:
            cmd = [
                self.ffmpeg_bin,
                "-y",
                "-err_detect", "ignore_err",
                "-fflags", "+genpts+igndts+discardcorrupt",
                "-i", input_file,
                "-c", "copy",
                "-movflags", "+faststart",
                temp_out
            ]
            res = subprocess.run(cmd, capture_output=True, text=True, timeout=90)
            if os.path.isfile(temp_out) and os.path.getsize(temp_out) > 1024:
                # Verify that output is readable
                probe = self._probe_media(temp_out)
                if probe.get("success") and len(probe.get("streams", [])) > 0:
                    if os.path.isfile(output_file):
                        os.remove(output_file)
                    os.rename(temp_out, output_file)
                    return {
                        "success": True,
                        "mode_used": "fast_remux",
                        "output_file": output_file,
                        "streams": probe["streams"],
                        "duration": probe.get("duration")
                    }
            if os.path.isfile(temp_out):
                os.remove(temp_out)
            return {"success": False, "error": res.stderr.strip() or "Fast remux could not salvage streams"}
        except Exception as e:
            if os.path.isfile(temp_out):
                os.remove(temp_out)
            return {"success": False, "error": str(e)}

    def _deep_transcode_repair(self, input_file: str, output_file: str) -> Dict[str, Any]:
        """
        Deep repair:
        Forces reading all packets, ignores broken macroblocks, conceals corrupted frames,
        and re-encodes into compliant H.264/AAC with faststart header.
        """
        temp_out = output_file + ".deep.mp4"
        try:
            cmd = [
                self.ffmpeg_bin,
                "-y",
                "-err_detect", "ignore_err",
                "-fflags", "+genpts+igndts+discardcorrupt",
                "-flags2", "+showall",
                "-i", input_file,
                "-c:v", "libx264",
                "-preset", "ultrafast",
                "-crf", "23",
                "-pix_fmt", "yuv420p",
                "-c:a", "aac",
                "-b:a", "160k",
                "-movflags", "+faststart",
                temp_out
            ]
            res = subprocess.run(cmd, capture_output=True, text=True, timeout=300)
            if os.path.isfile(temp_out) and os.path.getsize(temp_out) > 1024:
                probe = self._probe_media(temp_out)
                if probe.get("success"):
                    if os.path.isfile(output_file):
                        os.remove(output_file)
                    os.rename(temp_out, output_file)
                    return {
                        "success": True,
                        "mode_used": "deep_error_concealment",
                        "output_file": output_file,
                        "streams": probe["streams"],
                        "duration": probe.get("duration")
                    }
            if os.path.isfile(temp_out):
                os.remove(temp_out)
            return {"success": False, "error": res.stderr.strip() or "Deep transcode failed"}
        except Exception as e:
            if os.path.isfile(temp_out):
                os.remove(temp_out)
            return {"success": False, "error": str(e)}
