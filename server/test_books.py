import io
import json
import threading
import unittest
import zipfile
import struct
import zlib
from unittest.mock import patch

import requests
from app import Server
from book_source import BookSource, SourceError, public_url


def fixture_cover():
    def chunk(kind, data):
        return struct.pack('!I', len(data)) + kind + data + struct.pack('!I', zlib.crc32(kind + data))
    pixels = b''.join(b'\0' + bytes([68, 106, 83] if y < 32 else [236, 218, 174]) * 32 for y in range(48))
    return b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('!IIBBBBB', 32, 48, 8, 2, 0, 0, 0)) + chunk(b'IDAT', zlib.compress(pixels)) + chunk(b'IEND', b'')


def fixture_epub():
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w") as archive:
        archive.writestr("mimetype", "application/epub+zip")
        archive.writestr("META-INF/container.xml", '<container><rootfiles><rootfile full-path="content.opf"/></rootfiles></container>')
        archive.writestr("content.opf", '<package xmlns:dc="http://purl.org/dc/elements/1.1/"><metadata><dc:title>窗边的测试书</dc:title><dc:creator>Barden 流程测试</dc:creator></metadata><manifest><item id="ch1" href="ch1.xhtml" media-type="application/xhtml+xml"/></manifest><spine><itemref idref="ch1"/></spine></package>')
        archive.writestr("ch1.xhtml", '<html><body><h1>第一章 窗边</h1><p>这是 Barden 自行编写的流程测试文字。阳光照进书房，她翻开了手边的一本书。</p></body></html>')
    return buffer.getvalue()


class FixtureSource:
    """Only injected by tests; never selectable in the production server."""
    downloads = 0
    def connect(self, data):
        if data.get("password") == "incorrect":
            raise SourceError("账号连接失败", 401, "source_auth")
        return {"connected": True}
    def close(self):
        pass
    def search_books(self, query, extension, language, page):
        if query == "超时":
            raise SourceError("连接书源超时，请稍后重试。", 504, "timeout")
        if query == "无结果":
            return {"books": [], "hasMore": False}
        rows = [{"id": str(i), "hash": "test" + str(i), "title": title,
                 "author": "Barden 流程测试", "extension": ext, "publisher": "测试数据", "year": "2026",
                 "language": "中文", "filesizeString": "2 KB", "cover": "https://covers.example.test/"+str(i)+".png" if i in (1, 2) else ""}
                for i, title, ext in [(1, "窗边的测试书", "epub"), (2, "午后的测试书", "txt"),
                                      (3, "损坏的测试书", "epub"), (4, "额度测试", "epub"),
                                      (5, '<img src=x onerror="alert(1)">', "txt"), (6, "慢速测试书", "txt")]]
        if extension:
            rows = [r for r in rows if r["extension"] == extension]
        return {"books": rows if page == 1 else rows[:1], "hasMore": page == 1}
    def downloadBook(self, book):
        type(self).downloads += 1
        if book["id"] == "4":
            raise SourceError("下载额度已用完", 429, "quota")
        if book["id"] == "6":
            import time
            time.sleep(1.5)
        if book["id"] == "3":
            return "book.epub", b"bad book"
        if book["extension"] == "epub":
            return "book.epub", fixture_epub()
        return "book.txt", "第一章 午后\n这是一段原创的流程测试文字。书已经放进了书房。".encode()

    def cover(self, book):
        if book["id"] != "1":
            raise SourceError("封面暂不可用。", 415, "cover_format")
        return "image/png", fixture_cover()


class ServerTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.server = Server(("127.0.0.1", 0), factory=FixtureSource)
        cls.thread = threading.Thread(target=cls.server.serve_forever, daemon=True)
        cls.thread.start()
        cls.base = "http://127.0.0.1:" + str(cls.server.server_port)
    @classmethod
    def tearDownClass(cls):
        cls.server.shutdown()
        cls.server.server_close()
    def setUp(self):
        self.client = requests.Session()
        self.server.attempts.clear()
        self.client.headers.update({"X-Barden-Request": "1"})
    def tearDown(self):
        self.client.close()
    def post(self, path, data, **kwargs):
        return self.client.post(self.base + "/api/books/" + path, json=data, timeout=5, **kwargs)
    def login(self):
        response = self.post("connect", {"email": "reader@example.invalid", "password": "test-only"})
        self.assertEqual(response.status_code, 200)
        self.assertIn("HttpOnly", response.headers["Set-Cookie"])
        self.assertIn("SameSite=Strict", response.headers["Set-Cookie"])
    def test_search_download_and_cookie_isolation(self):
        self.login()
        response = self.post("search", {"query": "窗", "page": 1})
        self.assertEqual(response.status_code, 200)
        book = response.json()["books"][0]
        download = self.post("download", {"key": book["key"]})
        self.assertEqual(download.status_code, 200)
        self.assertTrue(download.content.startswith(b"PK"))
        other = requests.post(self.base + "/api/books/download", json={"key": book["key"]}, headers={"X-Barden-Request": "1"}, timeout=5)
        self.assertEqual(other.status_code, 401)
        self.assertEqual(self.post("disconnect", {}).status_code, 200)
        self.assertEqual(self.post("search", {"query": "窗"}).status_code, 401)
    def test_csrf_host_and_static_boundaries(self):
        self.assertEqual(requests.post(self.base + "/api/books/connect", json={}, timeout=5).status_code, 403)
        self.assertEqual(self.post("connect", {}, headers={"Origin": "https://example.invalid"}).status_code, 403)
        self.assertEqual(requests.get(self.base + "/", headers={"Host": "evil.invalid"}, timeout=5).status_code, 403)
        for path in ("/server/app.py", "/.venv/pyvenv.cfg", "/.env", "/tests/browser.mjs", "/server/", "/src/../../server/app.py"):
            self.assertEqual(self.client.get(self.base + path, timeout=5).status_code, 404, path)
        self.assertEqual(self.client.get(self.base + "/src/book-search.js", timeout=5).status_code, 200)
    def test_invalid_input_and_expired_download(self):
        self.login()
        for data in ({"query": ""}, {"query": "a", "format": "pdf"}, {"query": "a", "page": -1}, {"query": "a", "page": True}):
            self.assertEqual(self.post("search", data).status_code, 400)
        self.assertEqual(self.post("download", {"key": "not-a-search-result", "url": "http://127.0.0.1"}).status_code, 409)
    def test_upstream_failures_are_not_empty_results(self):
        self.login()
        self.assertEqual(self.post("search", {"query": "超时"}).status_code, 504)
        self.assertEqual(self.post("search", {"query": "无结果"}).json()["books"], [])
        self.post("search", {"query": "窗"})
        self.assertEqual(self.post("download", {"key": "4:test4"}).status_code, 429)

    def test_cover_matches_source_and_is_scoped_to_this_sessions_search(self):
        self.login()
        book = self.post("search", {"query": "窗"}).json()["books"][0]
        self.assertEqual(book["cover"], "/api/books/cover?key=1%3Atest1")
        self.assertNotIn("covers.example", json.dumps(book))
        # Image fetching must not hold the book API's transaction lock.
        session = next(v for k, v in self.server.sessions.items() if k == self.client.cookies.get('barden_books'))
        with session['lock']:
            response = self.client.get(self.base + book['cover'], timeout=5)
        self.assertEqual(response.headers['Content-Type'], 'image/png')
        self.assertEqual(response.content, fixture_cover())
        self.assertEqual(requests.get(self.base + book['cover'], timeout=5).status_code, 401)
        self.assertEqual(self.client.get(self.base + '/api/books/cover?key=missing&url=https://arbitrary.test', timeout=5).status_code, 404)
        self.assertEqual(self.client.get(self.base + '/api/books/cover?key=2%3Atest2', timeout=5).status_code, 415)


class TransportTests(unittest.TestCase):
    def test_cover_metadata_accepts_source_https_images_and_rejects_active_urls(self):
        source = BookSource()
        rows = [{"id": i, "hash": "abc", "extension": "epub", "cover": url} for i, url in enumerate([
            "https://covers.example.test/book.jpg", "javascript:alert(1)", "https://127.0.0.1/image", None], 1)]
        with patch.object(source, "_json", return_value={"books": rows}):
            books = source.search_books("Book", "epub", "", 1)['books']
        self.assertEqual(books[0]['cover'], rows[0]['cover'])
        self.assertTrue(all(not b['cover'] for b in books[1:]))
        source.close()

    def test_live_search_compatibility_requires_mobile_source_header(self):
        source = BookSource()
        with patch.object(source, "_fetch", return_value=b'{"success":1,"books":[]}') as call:
            source.search_books("Pride and Prejudice", "epub", "english", 1)
            self.assertEqual(call.call_args.kwargs["headers"]["source"], "android")
            self.assertEqual(call.call_args.kwargs["headers"]["accept"], "application/json")
        source.close()

    def test_http_400_distinguishes_password_login_policy_and_access_denial(self):
        class Response:
            status_code = 400
            headers = {"Content-Type": "application/json"}
            def __init__(self, message):
                self.data = json.dumps({"success": 0, "error": message}).encode()
            def __enter__(self):
                return self
            def __exit__(self, *_):
                pass
            def iter_content(self, _):
                yield self.data
        source = BookSource()
        cases = [("Incorrect email or password", "source_auth"),
                 ("Authorization failed", "browser_login_required"),
                 ("Access denied", "source_denied"),
                 ("credential=do-not-reflect", "source_rejected")]
        with patch("book_source.public_url", side_effect=lambda url, hosts: url):
            for message, code in cases:
                with patch.object(source.http, "request", return_value=Response(message)):
                    with self.assertRaises(SourceError) as caught:
                        source._json("POST", "/eapi/user/login", data={})
                    self.assertEqual(caught.exception.code, code)
                    self.assertNotIn("do-not-reflect", str(caught.exception))
        source.close()

    def test_no_arbitrary_or_local_download_urls(self):
        for url in ("http://books.example/a", "https://evil.example/a", "https://user:password@books.example/a", "https://books.example:8443/a"):
            with self.assertRaises(SourceError):
                public_url(url, {"books.example"})
        with patch("book_source.socket.getaddrinfo", return_value=[(2, 1, 6, "", ("127.0.0.1", 443))]):
            with self.assertRaises(SourceError):
                public_url("https://books.example/a", {"books.example"})
    def test_unmodified_client_search_uses_guarded_transport(self):
        source = BookSource()
        with patch.object(source, "_json", return_value={"books": [{"id": 1, "hash": "abc", "title": "Book", "extension": "epub"}, {"id": 2, "hash": "def", "extension": "pdf"}]}) as call:
            books = source.search_books("Book", "epub", "chinese", 2)["books"]
            self.assertEqual(len(books), 1)
            self.assertEqual(call.call_args.args, ("POST", "/eapi/book/search"))
            self.assertEqual(call.call_args.kwargs["data"]["extensions[]"], ["epub"])
        source.close()
    def test_download_has_size_format_and_html_guards(self):
        source = BookSource()
        with patch.object(source, "_json", return_value={"file": {"extension": "epub", "downloadLink": "https://books.example/a"}}), patch.object(source, "_download", return_value=b"<html>login</html>"):
            with self.assertRaises(SourceError):
                source.downloadBook({"id": "1", "hash": "abc"})
        source.close()


if __name__ == "__main__":
    unittest.main()
