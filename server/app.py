"""Local Barden preview + per-browser, memory-only book-source sessions."""
import argparse
import functools
import http.cookies
import ipaddress
import json
import secrets
import socket
import threading
import time
from collections import OrderedDict
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, quote, unquote, urlsplit

from book_source import BookSource, SourceError, configured_host

ROOT = Path(__file__).resolve().parents[1]
COOKIE = "barden_books"
SESSION_TTL = 8 * 60 * 60


class Server(ThreadingHTTPServer):
    daemon_threads = True

    def __init__(self, address, factory=BookSource, allowed_hosts=()):
        self.factory, self.sessions, self.session_lock = factory, {}, threading.Lock()
        self.attempts = {}
        self.cover_slots = threading.BoundedSemaphore(4)
        self.hosts = {"localhost", "127.0.0.1", "::1", *allowed_hosts}
        try:
            self.hosts.update(socket.gethostbyname_ex(socket.gethostname())[2])
        except OSError:
            pass
        super().__init__(address, functools.partial(Handler, directory=str(ROOT)))

    def session(self, token):
        now = time.monotonic()
        with self.session_lock:
            for key in list(self.sessions):
                item = self.sessions[key]
                if now - item["touched"] > SESSION_TTL and item["lock"].acquire(False):
                    item["source"].close()
                    del self.sessions[key]
                    item["lock"].release()
            item = self.sessions.get(token)
            if item:
                item["touched"] = now
            return item


class Handler(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        # Do not log search terms, account identifiers, request bodies or tokens.
        pass

    def end_headers(self):
        path = urlsplit(self.path).path
        if path == "/" or Path(path).suffix in (".html", ".js", ".css"):
            self.send_header("Cache-Control", "no-cache")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Referrer-Policy", "no-referrer")
        self.send_header("X-Frame-Options", "DENY")
        super().end_headers()

    def token(self):
        try:
            cookies = http.cookies.SimpleCookie(self.headers.get("Cookie", ""))
            return cookies[COOKIE].value if COOKIE in cookies else ""
        except http.cookies.CookieError:
            return ""

    def json(self, data, status=200, cookie=None):
        body = json.dumps(data, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(body)))
        if cookie is not None:
            secure = '; Secure' if getattr(self.server, 'public_origin', '').startswith('https://') else ''
            self.send_header("Set-Cookie", f"{COOKIE}={cookie}; HttpOnly; SameSite=Strict; Path=/api/books; Max-Age={SESSION_TTL if cookie else 0}{secure}")
        self.end_headers()
        self.wfile.write(body)

    def guard(self, mutation=False):
        host_header = self.headers.get("Host", "")
        host = urlsplit("http://" + host_header).hostname
        if host not in self.server.hosts:
            raise SourceError("预览地址未获允许。", 403, "host")
        origin = self.headers.get("Origin")
        if origin and origin != "http://" + host_header:
            raise SourceError("请从 Barden 页面发起请求。", 403, "origin")
        if mutation and self.headers.get("X-Barden-Request") != "1":
            raise SourceError("请求无效，请刷新页面重试。", 403, "csrf")

    def body(self):
        try:
            size = int(self.headers.get("Content-Length", "0"))
            if size < 1 or size > 8192:
                raise ValueError()
            if self.headers.get("Content-Type", "").split(";")[0] != "application/json":
                raise ValueError()
            self.connection.settimeout(10)
            body = json.loads(self.rfile.read(size))
            if not isinstance(body, dict):
                raise ValueError()
            return body
        except (ValueError, OSError):
            raise SourceError("请求内容无效。", 400, "input") from None

    def do_GET(self):
        if self.path.startswith("/api/"):
            self.api(False)
        else:
            self.serve_static(False)

    def do_HEAD(self):
        self.serve_static(True)

    def serve_static(self, head):
        try:
            self.guard()
            relative = unquote(urlsplit(self.path).path).lstrip("/") or "index.html"
            path = (ROOT / relative).resolve()
            if not path.is_relative_to(ROOT) or not path.is_file():
                self.send_error(404)
                return
            parts = path.relative_to(ROOT).parts
            allowed = (parts[0] in ("src", "assets") or
                       (parts[0] == "vendor" and len(parts) > 1 and parts[1] == "three") or
                       (len(parts) == 1 and path.suffix in (".html", ".css", ".png", ".webp", ".ico")))
            if not allowed or any(part.startswith(".") for part in parts):
                self.send_error(404)
                return
            if head:
                super().do_HEAD()
            else:
                super().do_GET()
        except SourceError as error:
            self.json({"error": str(error), "code": error.code}, error.status)

    def do_POST(self):
        self.api(True)

    def can_connect_source(self):
        return ipaddress.ip_address(self.client_address[0]).is_loopback

    def source_rate_key(self):
        return self.client_address[0]

    def api(self, mutation):
        try:
            self.guard(mutation)
            path = urlsplit(self.path).path
            token = self.token()
            session = self.server.session(token)
            if path == "/api/books/status" and not mutation:
                self.json({"connected": bool(session), "provider": "Z-Library", "host": configured_host(), "canConnect": self.can_connect_source(),
                           "formats": ["epub", "txt"], "maxBytes": 15 * 1024 * 1024})
                return
            if path == "/api/books/cover" and not mutation:
                if not session:
                    raise SourceError("请先连接书源账号。", 401, "login_required")
                self.cover(session)
                return
            if not mutation:
                raise SourceError("找不到此功能。", 404, "not_found")
            data = self.body()
            if path == "/api/books/connect":
                # Credentials must not travel across a plain-HTTP LAN preview.
                if not self.can_connect_source():
                    raise SourceError("当前是局域网 HTTP 预览，请先在这台电脑上连接书源。手机账号连接需配置 HTTPS 服务。", 403, "https_required")
                self.connect(data, token)
                return
            if path == "/api/books/disconnect":
                if session:
                    if not session["lock"].acquire(False):
                        raise SourceError("请求正在结束，请稍后断开。", 409, "busy")
                    try:
                        session["source"].close()
                        with self.server.session_lock:
                            self.server.sessions.pop(token, None)
                    finally:
                        session["lock"].release()
                self.json({"connected": False}, cookie="")
                return
            if not session:
                raise SourceError("请先连接书源账号。", 401, "login_required")
            if not session["lock"].acquire(False):
                raise SourceError("上一项请求还未结束，请稍后重试。", 409, "busy")
            try:
                if path == "/api/books/search":
                    self.search(session, data)
                elif path == "/api/books/download":
                    self.download(session, data)
                else:
                    raise SourceError("找不到此功能。", 404, "not_found")
            finally:
                session["lock"].release()
        except SourceError as error:
            self.json({"error": str(error), "code": error.code}, error.status)
        except (BrokenPipeError, ConnectionResetError):
            pass
        except Exception:
            self.json({"error": "暂时无法完成，请稍后重试。", "code": "internal"}, 500)

    def connect(self, fields, old_token):
        if fields.get("mode") == "token":
            keys = ("userId", "userKey")
        else:
            fields["mode"] = "password"
            keys = ("email", "password")
        if any(not isinstance(fields.get(k), str) or not 1 <= len(fields[k]) <= 512 for k in keys):
            raise SourceError("请填写完整的书源账号信息。", 400, "input")
        with self.server.session_lock:
            now = time.monotonic()
            key = self.source_rate_key()
            attempts = [t for t in self.server.attempts.get(key, []) if now - t < 60]
            if len(attempts) >= 6 or len(self.server.sessions) >= 64:
                raise SourceError("连接尝试过于频繁，请稍后重试。", 429, "rate_limit")
            self.server.attempts[key] = attempts + [now]
        source = self.server.factory()
        try:
            source.connect(fields)
        except Exception:
            source.close()
            raise
        token = secrets.token_urlsafe(32)
        with self.server.session_lock:
            old = self.server.sessions.pop(old_token, None)
            self.server.sessions[token] = {"source": source, "owner": getattr(self, 'owner', None), "touched": time.monotonic(),
                                           "lock": threading.Lock(), "books": OrderedDict()}
        if old:
            old["source"].close()
        self.json({"connected": True, "provider": "Z-Library"}, cookie=token)

    def search(self, session, data):
        query, extension, language = data.get("query", ""), data.get("format", ""), data.get("language", "")
        page = data.get("page", 1)
        if (not isinstance(query, str) or not 1 <= len(query.strip()) <= 200
                or extension not in ("", "epub", "txt") or language not in ("", "chinese", "english")
                or type(page) is not int or not 1 <= page <= 100):
            raise SourceError("请检查关键词和筛选条件。", 400, "input")
        result = session["source"].search_books(query.strip(), extension, language, page)
        books = []
        for book in result["books"]:
            key = book["id"] + ":" + book["hash"]
            session["books"][key] = book
            session["books"].move_to_end(key)
            while len(session["books"]) > 240:
                session["books"].popitem(last=False)
            books.append({**{k: v for k, v in book.items() if k not in ("id", "hash", "cover")},
                          "key": key, "sourceId": "zlibrary:" + book["id"] + ":" + book["hash"],
                          "cover": "/api/books/cover?key=" + quote(key, safe="") if book.get("cover") else ""})
        self.json({"books": books, "page": page, "hasMore": result["hasMore"]})

    def cover(self, session):
        key = parse_qs(urlsplit(self.path).query).get("key", [""])[0]
        book = session["books"].get(key)
        if not book:
            raise SourceError("请重新搜索这本书。", 404, "cover_missing")
        # Separate from the login/search lock: cover loads must not block a download.
        if not self.server.cover_slots.acquire(timeout=20):
            raise SourceError("封面暂不可用。", 503, "cover_busy")
        try:
            mime, content = session["source"].cover(book)
        finally:
            self.server.cover_slots.release()
        self.send_response(200)
        self.send_header("Content-Type", mime)
        self.send_header("Content-Length", str(len(content)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(content)

    def download(self, session, data):
        key = data.get("key")
        book = session["books"].get(key) if isinstance(key, str) else None
        if not book:
            raise SourceError("搜索结果已过期，请重新搜索后下载。", 409, "expired")
        filename, content = session["source"].downloadBook(book)
        extension = filename.rsplit(".", 1)[-1].lower()
        if extension not in ("epub", "txt") or len(content) > 15 * 1024 * 1024:
            raise SourceError("文件格式或大小不受支持。", 415, "format")
        self.send_response(200)
        self.send_header("Content-Type", "application/epub+zip" if extension == "epub" else "text/plain; charset=utf-8")
        self.send_header("X-Book-Format", extension)
        self.send_header("Content-Disposition", f'attachment; filename="book.{extension}"')
        self.send_header("Content-Length", str(len(content)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(content)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=4173)
    parser.add_argument("--allow-host", action="append", default=[])
    args = parser.parse_args()
    server = Server((args.host, args.port), allowed_hosts=args.allow_host)
    print(f"Barden: http://localhost:{args.port} · 书源会话仅保存在服务内存中", flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()
