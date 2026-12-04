"""Bounded transport around the pinned, unmodified Zlibrary-API client."""
import http.client
import base64
import ipaddress
import json
import os
import re
import socket
import ssl
import time
from urllib.parse import unquote, urljoin, urlsplit

import requests
from vendor.zlibrary.Zlibrary import Zlibrary

MAX_BOOK = 15 * 1024 * 1024
MAX_JSON = 2 * 1024 * 1024
MAX_COVER = 2 * 1024 * 1024
FORMATS = {"epub", "txt"}
DEFAULT_ZLIB_HOST = "z-lib.gd"


class SourceError(Exception):
    def __init__(self, message, status=502, code="source_unavailable"):
        super().__init__(message)
        self.status, self.code = status, code


def cover_mime(data):
    if data.startswith(b"\x89PNG\r\n\x1a\n"):
        return "image/png"
    if data.startswith(b"\xff\xd8\xff"):
        return "image/jpeg"
    if data[:6] in (b"GIF87a", b"GIF89a"):
        return "image/gif"
    if data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "image/webp"
    raise SourceError("封面暂不可用。", 415, "cover_format")


def configured_host():
    host = os.environ.get("BARDEN_ZLIB_HOST", DEFAULT_ZLIB_HOST).strip().lower()
    if not re.fullmatch(r"[a-z0-9][a-z0-9.-]*\.[a-z]{2,}", host):
        raise SourceError("书源域名配置不正确。", 503)
    return host


def upstream_error(result):
    """Map known failures without reflecting upstream request/credential strings."""
    message = str(result.get("error", "")).strip().lower()
    if "incorrect email or password" in message:
        return SourceError("邮箱或密码不正确，请重新填写。", 401, "source_auth")
    if "authorization failed" in message:
        return SourceError("书源暂不接受直接密码登录。请先在书源网页登录，再使用登录凭证连接。", 403, "browser_login_required")
    if "access denied" in message:
        return SourceError("书源拒绝了当前请求，请检查登录状态或稍后重试。", 403, "source_denied")
    return SourceError("书源未接受请求，请检查账号、下载额度或稍后重试。", 422, "source_rejected")


def public_url(url, allowed_hosts):
    """Only administrator-configured HTTPS hosts; never arbitrary client URLs."""
    parsed = urlsplit(url)
    host = (parsed.hostname or "").lower()
    if (parsed.scheme != "https" or parsed.username or parsed.password
            or parsed.port not in (None, 443) or host not in allowed_hosts):
        raise SourceError("书源返回了未配置的下载地址，请检查书源设置。")
    try:
        addresses = socket.getaddrinfo(host, 443, type=socket.SOCK_STREAM)
        if not addresses or any(not ipaddress.ip_address(a[4][0]).is_global for a in addresses):
            raise SourceError("书源地址不可用。")
    except socket.gaierror:
        raise SourceError("暂时无法连接书源，请稍后重试。") from None
    return url


def download_target(value, base):
    """Resolve an API-issued file URL; never accept a URL from a browser request.

    A file service is delegated by the configured EAPI, not added to the login
    allowlist. Legacy HTTP links are tried over TLS only, with no HTTP fallback.
    """
    try:
        if (not isinstance(value, str) or not value or len(value) > 8192
                or re.search(r"[\\\x00-\x1f\x7f]", value)):
            raise ValueError()
        parsed = urlsplit(urljoin(base, value))
        host = (parsed.hostname or "").lower()
        if (parsed.scheme not in ("https", "http")
                or parsed.username is not None or parsed.password is not None
                or parsed.port not in (None, 443 if parsed.scheme == "https" else 80)
                or len(host) > 253 or "." not in host
                or any(not re.fullmatch(r"[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?", label)
                       for label in host.split("."))):
            raise ValueError()
        try:
            ipaddress.ip_address(host)
        except ValueError:
            pass
        else:
            raise ValueError()
        return requests.utils.requote_uri(parsed._replace(scheme="https", netloc=host, fragment="").geturl())
    except ValueError:
        raise SourceError("书源返回的文件地址无效，请换一个图书版本重试。", 502, "download_address") from None


def download_addresses(host):
    try:
        addresses = socket.getaddrinfo(host, 443, type=socket.SOCK_STREAM)
    except socket.gaierror:
        raise SourceError(f"暂时无法解析图书文件服务器（{host}），请稍后重试。", 502, "download_dns") from None
    if not addresses or any(not ipaddress.ip_address(a[4][0]).is_global for a in addresses):
        raise SourceError("书源返回了不可用的文件服务器地址，请换一个图书版本重试。", 502, "download_address")
    return addresses


class DownloadConnection(http.client.HTTPSConnection):
    """Connect only to inspected IPs while verifying TLS against the host name."""
    def __init__(self, host, addresses, timeout):
        super().__init__(host, timeout=timeout, context=ssl.create_default_context(cafile=requests.certs.where()))
        self.addresses = addresses
        # Honor the same explicit/system proxy settings used by search, without
        # loading netrc or carrying the API Session's auth/cookie state.
        url = "https://" + host + "/"
        proxy = requests.utils.select_proxy(url, requests.utils.get_environ_proxies(url))
        self.proxy = None
        if proxy:
            try:
                parsed = urlsplit(proxy)
                if parsed.scheme != "http" or not parsed.hostname or parsed.port == 0:
                    raise ValueError()
                self.proxy = parsed
            except ValueError:
                raise SourceError("当前下载代理配置不受支持，请使用 HTTP CONNECT 代理。", 502, "download_proxy") from None

    def proxy_socket(self, address, timeout):
        proxy = self.proxy
        connection = http.client.HTTPConnection(proxy.hostname, proxy.port or 80, timeout=timeout)
        headers = {}
        if proxy.username is not None:
            auth = (unquote(proxy.username) + ":" + unquote(proxy.password or "")).encode()
            headers["Proxy-Authorization"] = "Basic " + base64.b64encode(auth).decode("ascii")
        # Even a proxy must connect to the checked IP. TLS still verifies the
        # original file hostname, and proxy auth goes only into CONNECT.
        connection.set_tunnel(address[0], 443, headers=headers)
        try:
            connection.connect()
            sock, connection.sock = connection.sock, None
            return sock
        finally:
            connection.close()

    def connect(self):
        # Do not resolve a second time: a DNS change must not bypass the check.
        started = time.monotonic()
        last_error = OSError("No reachable file server")
        for family, kind, proto, _, address in self.addresses[:4]:
            remaining = self.timeout - (time.monotonic() - started)
            if remaining <= 0:
                raise TimeoutError()
            sock = None
            try:
                if self.proxy:
                    sock = self.proxy_socket(address, remaining)
                else:
                    sock = socket.socket(family, kind, proto)
                    sock.settimeout(remaining)
                    sock.connect(address)
                self.sock = self._context.wrap_socket(sock, server_hostname=self.host)
                return
            except ssl.SSLError:
                if sock:
                    sock.close()
                raise
            except OSError as error:
                if sock:
                    sock.close()
                last_error = error
        raise last_error


class BookSource(Zlibrary):
    def __init__(self):
        super().__init__()
        host = configured_host()
        self.host = host
        self.allowed_hosts = {host}
        self.http = requests.Session()

    def close(self):
        self.http.close()

    def _fetch(self, method, url, limit=MAX_JSON, **kwargs):
        started = time.monotonic()
        try:
            for _ in range(4):
                public_url(url, self.allowed_hosts)
                with self.http.request(method, url, timeout=(8, 20), stream=True,
                                       allow_redirects=False, **kwargs) as response:
                    if response.status_code in (301, 302, 303, 307, 308):
                        # Never forward login bodies or cookies across redirects.
                        if method != "GET" or kwargs.get("cookies") or kwargs.get("params"):
                            raise SourceError("书源返回了跳转页面，暂时无法连接接口。")
                        url = urljoin(url, response.headers.get("Location", ""))
                        continue
                    if response.status_code == 429:
                        raise SourceError("书源请求过于频繁或额度已用完，请稍后再试。", 429, "quota")
                    if response.status_code in (400, 401, 403):
                        raw = bytearray()
                        for chunk in response.iter_content(4096):
                            raw.extend(chunk)
                            if len(raw) > 16384:
                                break
                        try:
                            result = json.loads(raw)
                        except (ValueError, UnicodeError):
                            result = None
                        if isinstance(result, dict) and result.get("success") in (False, 0):
                            raise upstream_error(result)
                        raise SourceError("书源拒绝了连接或要求网页验证，请稍后重试。", 403, "source_denied")
                    if response.status_code != 200:
                        raise SourceError("书源暂时没有响应，请稍后重试。")
                    length = response.headers.get("Content-Length", "")
                    if length.isdigit() and int(length) > limit:
                        raise SourceError("文件过大，当前支持 15 MB 以内的图书。", 413, "too_large")
                    content = bytearray()
                    for chunk in response.iter_content(65536):
                        content.extend(chunk)
                        if len(content) > limit:
                            raise SourceError("文件过大，当前支持 15 MB 以内的图书。", 413, "too_large")
                        if time.monotonic() - started > 90:
                            raise SourceError("书源响应超时，请稍后重试。", 504, "timeout")
                    return bytes(content)
            raise SourceError("书源跳转次数过多，请检查配置。")
        except requests.Timeout:
            raise SourceError("连接书源超时，请稍后重试。", 504, "timeout") from None
        except requests.RequestException:
            raise SourceError("暂时无法连接书源，请检查网络后重试。") from None

    def _json(self, method, path, **kwargs):
        # The mobile EAPI rejects book/search without this required marker.
        kwargs["headers"] = {**self._Zlibrary__headers, **kwargs.get("headers", {}),
                             "source": "android", "accept": "application/json"}
        raw = self._fetch(method, "https://" + self.host + path, **kwargs)
        try:
            result = json.loads(raw)
        except (ValueError, UnicodeError):
            raise SourceError("书源返回的内容无法识别，接口可能已变化。") from None
        if not isinstance(result, dict):
            raise SourceError("书源返回的内容不完整。")
        if result.get("success") in (False, 0):
            raise upstream_error(result)
        return result

    def _Zlibrary__makePostRequest(self, url, data=None, override=False):
        return self._json("POST", url, data=data or {}, cookies=self._Zlibrary__cookies)

    def _Zlibrary__makeGetRequest(self, url, params=None, cookies=None):
        return self._json("GET", url, params=params or {},
                          cookies=self._Zlibrary__cookies if cookies is None else cookies)

    def connect(self, fields):
        try:
            if fields.get("mode") == "token":
                result = self.loginWithToken(fields["userId"], fields["userKey"])
            else:
                result = self.login(fields["email"], fields["password"])
            if not self.isLoggedIn():
                raise SourceError("连接未成功，请检查账号信息。", 401, "source_auth")
            return {"connected": True, "provider": "Z-Library"}
        except (KeyError, TypeError):
            raise SourceError("登录响应不完整，书源接口可能已变化。") from None

    def search_books(self, query, extension, language, page):
        result = self.search(message=query, extensions=[extension] if extension else ["epub", "txt"],
                             languages=language or None, page=page, limit=12)
        rows = result.get("books")
        if not isinstance(rows, list):
            raise SourceError("无法读取搜索结果，书源接口可能已变化。")
        books = []
        for row in rows[:12]:
            if not isinstance(row, dict):
                continue
            ext = str(row.get("extension", "")).lower()
            book_id, book_hash = str(row.get("id", "")), str(row.get("hash", ""))
            if ext not in FORMATS or not re.fullmatch(r"\d{1,20}", book_id) or not re.fullmatch(r"[a-zA-Z0-9_-]{1,128}", book_hash):
                continue
            try:
                cover = download_target(row.get("cover"), "https://" + self.host + "/")
            except SourceError:
                cover = ""
            books.append({"id": book_id, "hash": book_hash, "extension": ext, "cover": cover,
                          **{key: str(row.get(key) or "")[:500] for key in
                             ("title", "author", "publisher", "year", "language", "filesizeString")}})
        return {"books": books, "hasMore": len(rows) >= 12}

    def _Zlibrary__getBookFile(self, bookid, hashid):
        result = self._json("GET", f"/eapi/book/{bookid}/{hashid}/file", cookies=self._Zlibrary__cookies)
        item = result.get("file", {})
        extension = str(item.get("extension", "")).lower()
        if extension not in FORMATS:
            raise SourceError("当前阅读器支持 TXT 和无 DRM 的 EPUB。", 415, "format")
        url = item.get("downloadLink")
        if not isinstance(url, str):
            raise SourceError("书源没有提供下载文件，请检查下载额度。", 422, "quota")
        content = self._download(url)
        if not content or content.lstrip()[:100].lower().startswith((b"<!doctype html", b"<html")):
            raise SourceError("书源返回了网页而非图书，请稍后重试。")
        if extension == "epub" and not content.startswith(b"PK"):
            raise SourceError("下载内容不是有效的 EPUB。", 415, "format")
        return "book." + extension, content

    def cover(self, book):
        if not book.get("cover"):
            raise SourceError("这本书暂未提供封面。", 404, "cover_missing")
        content = self._download(book["cover"], limit=MAX_COVER, seconds=15, authenticated=False,
                                 accept="image/png,image/jpeg,image/webp,image/gif")
        return cover_mime(content), content

    def _download(self, link, *, limit=None, seconds=90, authenticated=True, accept="application/epub+zip,text/plain,*/*"):
        """Fetch only the file link returned by this source's book/file endpoint.

        The download chain has its own short-lived trust scope. It never expands
        API/login hosts, uses no API session cookie jar, and reads no netrc
        credentials. Each redirect must pass HTTPS and public-IP validation.
        """
        limit = MAX_BOOK if limit is None else limit
        url = download_target(link, "https://" + self.host + "/")
        started = time.monotonic()
        visited = set()
        for _ in range(4):
            if url in visited:
                raise SourceError("图书文件地址发生循环跳转，请换一个版本或稍后重试。", 502, "download_redirect")
            visited.add(url)
            parsed = urlsplit(url)
            host = parsed.hostname
            addresses = download_addresses(host)
            remaining = seconds - (time.monotonic() - started)
            if remaining <= 0:
                raise SourceError("图书下载超时，请稍后重试。", 504, "timeout")
            connection = DownloadConnection(host, addresses, min(8, remaining))
            response = None
            try:
                headers = {"User-Agent": self._Zlibrary__headers["user-agent"], "Accept": accept,
                           "Accept-Encoding": "identity"}
                # A same-origin file route may need the login; never forward it
                # to the separate CDN or inherit cookies across a redirect.
                if authenticated and host == self.host:
                    headers["Cookie"] = "; ".join(f"{key}={value}" for key, value in self._Zlibrary__cookies.items())
                path = parsed.path or "/"
                if parsed.query:
                    path += "?" + parsed.query
                connection.request("GET", path, headers=headers)
                connection.sock.settimeout(min(20, max(0.1, seconds - (time.monotonic() - started))))
                response = connection.getresponse()
                if response.status in (301, 302, 303, 307, 308):
                    url = download_target(response.getheader("Location", ""), url)
                    continue
                if response.status == 429:
                    raise SourceError("书源请求过于频繁或额度已用完，请稍后再试。", 429, "quota")
                if response.status in (401, 403, 404, 410):
                    raise SourceError("图书文件链接已失效或暂不可用，请重新搜索后重试。", 502, "download_unavailable")
                if response.status != 200:
                    raise SourceError(f"图书文件服务器（{host}）暂时没有响应，请稍后重试。", 502, "download_unavailable")
                if response.getheader("Content-Type", "").split(";")[0].lower() in ("text/html", "application/xhtml+xml"):
                    raise SourceError("书源返回了网页而非图书，请换一个版本或稍后重试。", 502, "download_html")
                length = response.getheader("Content-Length", "")
                if length.isdigit() and int(length) > limit:
                    raise SourceError("文件超过大小限制。", 413, "too_large")
                content = bytearray()
                while True:
                    remaining = seconds - (time.monotonic() - started)
                    if remaining <= 0:
                        raise TimeoutError()
                    # read1 returns after a single read so the overall deadline
                    # also applies to a server that sends bytes very slowly.
                    if connection.sock:
                        connection.sock.settimeout(min(20, remaining))
                    chunk = response.read1(65536)
                    if not chunk:
                        break
                    content.extend(chunk)
                    if len(content) > limit:
                        raise SourceError("文件超过大小限制。", 413, "too_large")
                if length.isdigit() and len(content) != int(length):
                    raise SourceError("图书文件下载不完整，请重试。", 502, "download_incomplete")
                return bytes(content)
            except ssl.SSLError:
                raise SourceError(f"图书文件服务器（{host}）无法建立安全连接，请换一个版本或稍后重试。", 502, "download_tls") from None
            except TimeoutError:
                raise SourceError("图书下载超时，请稍后重试。", 504, "timeout") from None
            except (OSError, http.client.HTTPException):
                raise SourceError(f"暂时无法连接图书文件服务器（{host}），请稍后重试。", 502, "download_network") from None
            finally:
                if response is not None:
                    response.close()
                connection.close()
        raise SourceError("图书文件地址跳转过多，请换一个版本或稍后重试。", 502, "download_redirect")
