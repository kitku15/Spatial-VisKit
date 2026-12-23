#!/usr/bin/env python3
"""
Spatial-VisKit Local Dataset Tunnel Helper (stdlib only, Python 3.8+)

Serves a local scSpatial-Kit output folder (run_<md5>/ containing dataset_config.json
and *.zarr/) over 127.0.0.1 using a multi-threaded HTTP/1.1 server with CORS,
Range/HEAD support, and Zarr JSON headers, then opens a temporary Cloudflare Quick
Tunnel (https://*.trycloudflare.com) so a cloud-hosted Spatial-VisKit (e.g. Vercel)
can load your local dataset with zero gigabyte upload wait.

Usage:
    python serve_local.py /path/to/run_xxxxxx
    python serve_local.py /path/to/run_xxxxxx --app-url https://your-app.vercel.app
    python serve_local.py /path/to/run_xxxxxx --no-tunnel --port 8765
"""

import argparse
import mimetypes
import os
import re
import shutil
import signal
import socket
import subprocess
import sys
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import quote, unquote, urlparse

ZARR_JSON_NAMES = {".zmetadata", ".zattrs", ".zgroup", ".zarray"}
TRYCLOUDFLARE_RE = re.compile(r"https://[a-zA-Z0-9-]+\.trycloudflare\.com")


def _safe_resolve_under_root(root_resolved: Path, rel_url_path: str) -> Path | None:
    """Resolve a URL path strictly inside root_resolved, rejecting ../ escapes."""
    clean = unquote(urlparse(rel_url_path).path).lstrip("/")
    # Normalize POSIX/Windows separators and reject explicit parent traversal
    parts = [p for p in clean.replace("\\", "/").split("/") if p not in ("", ".")]
    if any(p == ".." for p in parts):
        return None
    candidate = (root_resolved / Path(*parts)).resolve() if parts else root_resolved
    try:
        if os.path.commonpath([str(root_resolved), str(candidate)]) != str(root_resolved):
            return None
    except ValueError:
        return None
    return candidate


def _guess_content_type(path: Path) -> str:
    if path.name in ZARR_JSON_NAMES or path.suffix.lower() == ".json":
        return "application/json"
    guessed, _ = mimetypes.guess_type(str(path))
    return guessed or "application/octet-stream"


def _parse_range_header(range_header: str, file_size: int) -> tuple[int, int] | None:
    """Parse a single HTTP byte Range header into inclusive (start, end)."""
    if not range_header or not range_header.startswith("bytes="):
        return None
    spec = range_header[6:].split(",")[0].strip()
    if "-" not in spec:
        return None
    start_str, end_str = spec.split("-", 1)
    try:
        if start_str == "":
            # Suffix range: bytes=-500
            suffix_len = int(end_str)
            if suffix_len <= 0:
                return None
            start = max(0, file_size - suffix_len)
            end = file_size - 1
        else:
            start = int(start_str)
            end = int(end_str) if end_str else file_size - 1
    except ValueError:
        return None
    if start < 0 or end < start or start >= file_size:
        return None
    return start, min(end, file_size - 1)


def make_handler(root_dir: Path):
    root_resolved = root_dir.resolve()

    class SpatialZarrHandler(BaseHTTPRequestHandler):
        protocol_version = "HTTP/1.1"

        def log_message(self, fmt: str, *args) -> None:
            # Keep terminal output focused on the tunnel URL; silence noisy chunk logs
            return

        def _send_cors_headers(self) -> None:
            self.send_header("Access-Control-Allow-Origin", "*")
            self.send_header("Access-Control-Allow-Methods", "GET, HEAD, OPTIONS")
            self.send_header(
                "Access-Control-Allow-Headers",
                "Range, Content-Type, Accept, If-None-Match, If-Modified-Since",
            )
            self.send_header(
                "Access-Control-Expose-Headers",
                "Content-Length, Content-Range, Accept-Ranges",
            )

        def do_OPTIONS(self) -> None:
            self.send_response(204)
            self._send_cors_headers()
            self.send_header("Content-Length", "0")
            self.end_headers()

        def do_HEAD(self) -> None:
            self._serve_file(send_body=False)

        def do_GET(self) -> None:
            self._serve_file(send_body=True)

        def _serve_file(self, send_body: bool) -> None:
            target = _safe_resolve_under_root(root_resolved, self.path)
            if target is None:
                body = b"Forbidden"
                self.send_response(403)
                self._send_cors_headers()
                self.send_header("Content-Type", "text/plain; charset=utf-8")
                self.send_header("Content-Length", str(len(body)))
                self.end_headers()
                if send_body:
                    self.wfile.write(body)
                return

            if not target.is_file():
                body = b"Not Found"
                self.send_response(404)
                self._send_cors_headers()
                self.send_header("Content-Type", "text/plain; charset=utf-8")
                self.send_header("Content-Length", str(len(body)))
                self.end_headers()
                if send_body:
                    self.wfile.write(body)
                return

            file_size = target.stat().st_size
            content_type = _guess_content_type(target)
            range_hdr = self.headers.get("Range")

            start = 0
            end = file_size - 1
            status = 200

            if range_hdr:
                parsed = _parse_range_header(range_hdr, file_size)
                if parsed is None:
                    self.send_response(416)
                    self._send_cors_headers()
                    self.send_header("Content-Range", f"bytes */{file_size}")
                    self.send_header("Content-Length", "0")
                    self.end_headers()
                    return
                start, end = parsed
                status = 206

            length = max(0, end - start + 1) if file_size > 0 else 0
            self.send_response(status)
            self._send_cors_headers()
            self.send_header("Content-Type", content_type)
            self.send_header("Accept-Ranges", "bytes")
            self.send_header("Cache-Control", "public, max-age=3600")
            self.send_header("Content-Length", str(length))
            if status == 206:
                self.send_header("Content-Range", f"bytes {start}-{end}/{file_size}")
            self.end_headers()

            if not send_body or length == 0:
                return

            chunk_size = 65536
            try:
                with open(target, "rb") as f:
                    f.seek(start)
                    remaining = length
                    while remaining > 0:
                        data = f.read(min(chunk_size, remaining))
                        if not data:
                            break
                        self.wfile.write(data)
                        remaining -= len(data)
            except (BrokenPipeError, ConnectionResetError):
                pass

    return SpatialZarrHandler


def _find_free_port(preferred: int) -> int:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        try:
            s.bind(("127.0.0.1", preferred))
            return s.getsockname()[1]
        except OSError:
            s.bind(("127.0.0.1", 0))
            return s.getsockname()[1]


def _print_cloudflared_install_help() -> None:
    print("\n[!] 'cloudflared' was not found on your PATH.\n")
    print("Install it once, then re-run this command:")
    print("  macOS (Homebrew):   brew install cloudflared")
    print("  Windows (winget):   winget install --id Cloudflare.cloudflared")
    print("  Linux / Manual:     https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/downloads/\n")
    print("Or run with --no-tunnel to serve locally on http://127.0.0.1:<port> only.")


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Serve a local Spatial-VisKit dataset bundle over a temporary HTTPS tunnel."
    )
    parser.add_argument(
        "dataset_dir",
        help="Path to your local dataset folder (containing dataset_config.json and *.zarr).",
    )
    parser.add_argument(
        "--port",
        type=int,
        default=8765,
        help="Local loopback port on 127.0.0.1 (default: 8765; auto-selects free port if busy).",
    )
    parser.add_argument(
        "--app-url",
        default="",
        help="Optional Spatial-VisKit web URL (e.g. https://spatial-viskit.vercel.app) to print a clickable launch link.",
    )
    parser.add_argument(
        "--no-tunnel",
        action="store_true",
        help="Serve on 127.0.0.1 only without launching cloudflared.",
    )
    args = parser.parse_args()

    dataset_dir = Path(args.dataset_dir).expanduser().resolve()
    if not dataset_dir.is_dir():
        print(f"[Error] Folder does not exist: {dataset_dir}", file=sys.stderr)
        return 1

    cfg_path = dataset_dir / "dataset_config.json"
    if not cfg_path.is_file():
        print(
            f"[Warning] dataset_config.json not found in {dataset_dir}.\n"
            "          Make sure you pointed to the run_<md5>/ folder (not a parent directory)."
        )

    cloudflared_bin = None
    if not args.no_tunnel:
        cloudflared_bin = shutil.which("cloudflared")
        if not cloudflared_bin:
            _print_cloudflared_install_help()
            return 1

    port = _find_free_port(args.port)
    server = ThreadingHTTPServer(("127.0.0.1", port), make_handler(dataset_dir))
    server.daemon_threads = True

    srv_thread = threading.Thread(target=server.serve_forever, daemon=True)
    srv_thread.start()

    local_url = f"http://127.0.0.1:{port}"
    mode = "full" if (dataset_dir / "aux_data").is_dir() else "lite"
    title = dataset_dir.name

    print(f"Serving local dataset: {dataset_dir}")
    print(f"Loopback HTTP/1.1 server: {local_url} (bound strictly to 127.0.0.1)")

    if args.no_tunnel:
        print("\nPress Ctrl+C to stop.")
        try:
            srv_thread.join()
        except KeyboardInterrupt:
            pass
        finally:
            server.shutdown()
            server.server_close()
        return 0

    print("Opening temporary Cloudflare Quick Tunnel...")
    proc = subprocess.Popen(
        [cloudflared_bin, "tunnel", "--url", local_url],
        stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT,
        text=True,
        bufsize=1,
    )

    def _shutdown(*_args):
        if proc.poll() is None:
            proc.terminate()
        server.shutdown()

    signal.signal(signal.SIGINT, _shutdown)
    if hasattr(signal, "SIGTERM"):
        signal.signal(signal.SIGTERM, _shutdown)

    tunnel_url = None
    try:
        assert proc.stdout is not None
        for line in proc.stdout:
            match = TRYCLOUDFLARE_RE.search(line)
            if match and not tunnel_url:
                tunnel_url = match.group(0)
                print("\n" + "=" * 72)
                print("TUNNEL READY (temporary unlisted link — closes when you press Ctrl+C)")
                print(f"  Dataset URL:  {tunnel_url}")
                if args.app_url:
                    base_app = args.app_url.rstrip("/")
                    launch = (
                        f"{base_app}/?data={quote(tunnel_url, safe='')}"
                        f"&mode={mode}&title={quote(title)}"
                    )
                    print(f"  Open in App:  {launch}")
                else:
                    print("  Paste the Dataset URL above into Spatial-VisKit -> Remote URL.")
                print("=" * 72 + "\n")
                print("Press Ctrl+C to close the tunnel and stop serving.")
        proc.wait()
    except KeyboardInterrupt:
        pass
    finally:
        if proc.poll() is None:
            proc.terminate()
            try:
                proc.wait(timeout=3)
            except subprocess.TimeoutExpired:
                proc.kill()
        server.shutdown()
        server.server_close()
        print("\nTunnel closed.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
