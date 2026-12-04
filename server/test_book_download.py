import io
import socket
import ssl
import unittest
from unittest.mock import MagicMock, patch

from book_source import (BookSource, DownloadConnection, SourceError,
                         download_addresses, download_target)
from test_books import fixture_cover, fixture_epub


def address(ip="93.184.215.14"):
    return [(socket.AF_INET, socket.SOCK_STREAM, socket.IPPROTO_TCP, "", (ip, 443))]


class Response:
    def __init__(self, status=200, body=b"", **headers):
        self.status, self.body, self.headers = status, io.BytesIO(body), headers
        self.closed = False

    def getheader(self, name, default=""):
        return self.headers.get(name, default)

    def read1(self, size):
        return self.body.read(size)

    def close(self):
        self.closed = True


class DownloadTests(unittest.TestCase):
    def test_cover_preserves_image_bytes_and_never_sends_account_cookies_even_to_source_host(self):
        self.responses += [Response(302, Location='https://covers.example.test/1.png'), Response(body=fixture_cover())]
        mime, content = self.source.cover({'cover': 'https://' + self.source.host + '/cover/1'})
        self.assertEqual((mime, content), ('image/png', fixture_cover()))
        self.assertTrue(all('Cookie' not in row[3] and 'Authorization' not in row[3] for row in self.requests))

    def test_cover_rejects_webpages_svg_and_oversized_images(self):
        for response in [Response(body=b'<svg xmlns="http://www.w3.org/2000/svg"/>'), Response(body=b'<html>login</html>'), Response(**{'Content-Length': str(2*1024*1024+1)})]:
            self.responses.append(response)
            with self.assertRaises(SourceError):
                self.source.cover({'cover': 'https://covers.example.test/1'})

    def setUp(self):
        self.source = BookSource()
        self.source._Zlibrary__cookies.update({"remix_userid": "test-user", "remix_userkey": "test-secret"})
        self.requests, self.connections, self.responses = [], [], []
        self.dns = patch("book_source.socket.getaddrinfo", return_value=address()).start()
        self.connection_factory = patch("book_source.DownloadConnection", side_effect=self.connection).start()
        self.addCleanup(patch.stopall)
        self.addCleanup(self.source.close)

    def connection(self, host, addresses, timeout):
        connection = MagicMock()
        connection.request.side_effect = lambda method, path, headers: self.requests.append((host, method, path, headers))
        connection.getresponse.side_effect = lambda: self.responses.pop(0)
        self.connections.append(connection)
        return connection

    def download(self, url):
        with patch.object(self.source, "_json", return_value={"success": 1, "file": {"extension": "epub", "downloadLink": url}}):
            return self.source.downloadBook({"id": "42", "hash": "abc"})

    def test_api_issued_cdn_file_without_static_host_configuration(self):
        body = fixture_epub()
        response = Response(body=body, **{"Content-Type": "application/epub+zip", "Content-Length": str(len(body))})
        self.responses.append(response)
        name, content = self.download("https://files.example.test/book.epub?ticket=one-use")
        self.assertEqual((name, content), ("book.epub", body))
        self.assertNotIn("Cookie", self.requests[0][3])
        self.assertNotIn("Authorization", self.requests[0][3])
        self.assertEqual(self.source.allowed_hosts, {self.source.host})
        self.assertTrue(response.closed)
        self.connections[0].close.assert_called_once()

    def test_relative_mirror_link_redirects_to_cdn_without_credentials(self):
        first = Response(302, Location="//files.example.test/a")
        self.responses += [first, Response(307, Location="https://edge.example.test/b"), Response(body=fixture_epub())]
        self.download("/dl/42")
        self.assertIn("test-secret", self.requests[0][3]["Cookie"])
        self.assertTrue(all("Cookie" not in row[3] for row in self.requests[1:]))
        self.assertEqual([call.args[0] for call in self.dns.call_args_list],
                         [self.source.host, "files.example.test", "edge.example.test"])
        self.assertTrue(first.closed)

    def test_http_links_are_upgraded_and_never_fetched_in_cleartext(self):
        self.responses += [Response(302, Location="http://edge.example.test:80/b"), Response(body=fixture_epub())]
        self.download("http://files.example.test:80/a")
        self.assertEqual([r[0] for r in self.requests], ["files.example.test", "edge.example.test"])
        self.assertEqual(download_target("http://files.example.test:80/a?q=1", "https://z-lib.gd/"),
                         "https://files.example.test/a?q=1")

    def test_unsafe_urls_never_reach_transport(self):
        for url in ("file:///etc/passwd", "ftp://files.example.test/a", "https://127.0.0.1/a",
                    "https://[::1]/a", "https://user:pass@files.example.test/a",
                    "https://files.example.test:8443/a", "https://files.example.test:not-a-port/a",
                    "https://files.example.test\\@127.0.0.1/a", "https://files.example.test/a\r\nHeader:x"):
            with self.subTest(url=url), self.assertRaises(SourceError):
                self.download(url)
        self.connection_factory.assert_not_called()

    def test_unicode_filenames_are_encoded_without_changing_signed_query(self):
        self.responses.append(Response(body=fixture_epub()))
        self.download("https://files.example.test/书 名.epub?ticket=a%2Fb+c%3D")
        self.assertEqual(self.requests[0][2], "/%E4%B9%A6%20%E5%90%8D.epub?ticket=a%2Fb+c%3D")

    def test_private_or_mixed_dns_is_blocked_on_every_redirect(self):
        for addresses in (address("127.0.0.1"), address("10.0.0.5"), address("169.254.169.254"),
                          address() + address("192.168.0.1"), address("::1")):
            with self.subTest(addresses=addresses):
                self.dns.return_value = addresses
                with self.assertRaises(SourceError):
                    self.download("https://files.example.test/a")
        self.connection_factory.assert_not_called()
        self.dns.side_effect = [address(), address("10.0.0.5")]
        self.responses.append(Response(302, Location="https://private.example.test/a"))
        with self.assertRaises(SourceError):
            self.download("https://files.example.test/a")
        self.assertEqual(len(self.connections), 1)

    def test_loop_and_redirect_limit(self):
        self.responses.append(Response(302, Location="/a"))
        with self.assertRaises(SourceError) as caught:
            self.download("https://files.example.test/a")
        self.assertEqual(caught.exception.code, "download_redirect")
        self.responses += [Response(302, Location=f"https://edge{i}.example.test/b") for i in range(4)]
        with self.assertRaises(SourceError) as caught:
            self.download("https://files.example.test/a")
        self.assertEqual(caught.exception.code, "download_redirect")
        self.assertEqual(len(self.connections), 5)

    def test_size_limits_with_and_without_content_length(self):
        for response in (Response(**{"Content-Length": "100"}), Response(body=b"x" * 33)):
            self.responses.append(response)
            with patch("book_source.MAX_BOOK", 32), self.assertRaises(SourceError) as caught:
                self.download("https://files.example.test/a")
            self.assertEqual(caught.exception.status, 413)
            self.assertTrue(response.closed)

    def test_incomplete_html_or_expired_files_are_not_imported(self):
        cases = [(Response(body=b"PK", **{"Content-Length": "100"}), "download_incomplete"),
                 (Response(body=b"webpage", **{"Content-Type": "text/html"}), "download_html"),
                 (Response(403), "download_unavailable"), (Response(429), "quota")]
        for response, code in cases:
            self.responses.append(response)
            with self.assertRaises(SourceError) as caught:
                self.download("https://files.example.test/a?ticket=private-token")
            self.assertEqual(caught.exception.code, code)
            self.assertNotIn("private-token", str(caught.exception))

    def test_tls_and_network_errors_do_not_expose_signed_url(self):
        for exception, code in ((ssl.SSLError("secret-in-error"), "download_tls"),
                                (TimeoutError("secret-in-error"), "timeout"),
                                (OSError("secret-in-error"), "download_network")):
            self.connection_factory.side_effect = lambda *args: self.failing_connection(exception)
            with self.assertRaises(SourceError) as caught:
                self.download("https://files.example.test/a?ticket=private-token")
            self.assertEqual(caught.exception.code, code)
            self.assertNotIn("private-token", str(caught.exception))
            self.assertNotIn("secret-in-error", str(caught.exception))

    @staticmethod
    def failing_connection(exception):
        connection = MagicMock()
        connection.request.side_effect = exception
        return connection


class PinnedConnectionTests(unittest.TestCase):
    def test_connection_uses_inspected_ip_and_verifies_original_hostname(self):
        with patch("book_source.socket.getaddrinfo", return_value=address()) as dns:
            addresses = download_addresses("files.example.test")
        with patch("book_source.requests.utils.get_environ_proxies", return_value={}):
            connection = DownloadConnection("files.example.test", addresses, 8)
        connection._context = MagicMock()
        with patch("book_source.socket.socket") as make_socket, patch("book_source.socket.getaddrinfo") as later_dns:
            connection.connect()
            make_socket.return_value.connect.assert_called_once_with(("93.184.215.14", 443))
            connection._context.wrap_socket.assert_called_once_with(make_socket.return_value, server_hostname="files.example.test")
            later_dns.assert_not_called()
        dns.assert_called_once()
        connection.close()

    def test_proxy_connect_uses_checked_ip_and_keeps_auth_in_tunnel_only(self):
        with patch("book_source.requests.utils.get_environ_proxies", return_value={"https": "http://proxy-user:proxy-pass@127.0.0.1:7890"}):
            connection = DownloadConnection("files.example.test", address(), 8)
        connection._context = MagicMock()
        with patch("book_source.http.client.HTTPConnection") as proxy_factory:
            tunnel = proxy_factory.return_value
            tunnel_sock = tunnel.sock
            connection.connect()
            proxy_factory.assert_called_once()
            self.assertEqual(proxy_factory.call_args.args, ("127.0.0.1", 7890))
            self.assertEqual(tunnel.set_tunnel.call_args.args, ("93.184.215.14", 443))
            self.assertIn("Proxy-Authorization", tunnel.set_tunnel.call_args.kwargs["headers"])
            connection._context.wrap_socket.assert_called_once_with(tunnel_sock, server_hostname="files.example.test")
            self.assertIsNone(tunnel.sock)
            tunnel.close.assert_called_once()
        connection.close()


if __name__ == "__main__":
    unittest.main()
