import Foundation

func expect(_ value: @autoclosure () -> Bool, _ message: String) throws {
    if !value() { throw SourceFailure("TEST FAILED: "+message, "test") }
}
func rejected(_ code: String? = nil, _ operation: () async throws -> Void) async throws {
    do { try await operation() } catch let error as SourceFailure {
        try expect(code == nil || error.code == code, "unexpected rejection \(error.code)"); return
    }
    throw SourceFailure("TEST FAILED: expected rejection", "test")
}
final class Fixture {
    var mode = "", requested: [(URL, [String: String])] = []
    var profileFailures = 0
    func send(_ url: URL, _ method: String, _ headers: [String: String], _ body: Data?, _ limit: Int, _ timeout: TimeInterval) async throws -> (Data, HTTPURLResponse) {
        requested.append((url, headers))
        var result: SourceJSON = [:], extra: [String: String] = [:]
        switch url.path {
        case "/eapi/user/login": result = ["success": 1, "user": ["id": 42, "remix_userkey": "fixture-token"]]
        case "/eapi/book/search":
            try expect(headers["source"] == "android", "book source header")
            try expect(headers["Cookie"]?.contains("remix_userkey=fixture-token") == true, "book session cookie")
            result = ["success": 1, "books": [["id": 123, "hash": "abc", "extension": "txt", "title": "测试", "cover": "https://example.org/cover.png"]]]
        case "/eapi/book/123/abc/file": result = ["success": 1, "file": ["extension": "txt", "downloadLink": "http://example.org/book.txt"]]
        case "/book.txt":
            try expect(url.scheme == "https" && headers["Cookie"] == nil, "CDN uses HTTPS without credentials")
            return (Data("第一章\n这是测试文本。".utf8), HTTPURLResponse(url: url, statusCode: 200, httpVersion: nil, headerFields: ["Content-Type": "text/plain"])!)
        case "/eapi/login/qrcode/unikey": result = ["code": 200, "unikey": "fixture-qr"]
        case "/eapi/login/qrcode/client/login":
            result = ["code": 803]; extra["Set-Cookie"] = "MUSIC_U=fixture-music; Path=/; Secure; HttpOnly, __csrf=fixture-csrf; Path=/; Secure"
        case "/weapi/w/nuser/account/get":
            try expect(headers["Cookie"]?.contains("MUSIC_U=fixture-music") == true, "QR session cookie")
            try expect(headers["Cookie"]?.contains("__csrf=fixture-csrf") == true, "combined Set-Cookie parsed")
            if profileFailures > 0 {
                profileFailures -= 1
                throw SourceFailure("手机暂时无法连接该服务，请检查网络后重试。", "source_network")
            }
            result = mode == "expired" ? ["code": 301] : ["code": 200, "profile": ["userId": 123, "nickname": "Fixture"]]
        case "/weapi/user/playlist": result = ["code": 200, "playlist": [["id": 9, "name": "歌单", "trackCount": 1]], "more": false]
        case "/weapi/v6/playlist/detail": result = ["code": 200, "playlist": ["trackIds": [["id": 12345678901234]]]]
        case "/weapi/v3/song/detail": result = ["code": 200, "songs": [["id": 12345678901234, "name": "测试歌曲", "ar": [["name": "作曲家"]], "al": ["picUrl": "http://p1.music.126.net/cover.jpg"], "dt": 180000]]]
        case "/weapi/song/enhance/player/url/v1":
            var item: SourceJSON = ["id": 12345678901234, "url": "http://m701.music.126.net/fixture.mp3", "expi": 600]
            if mode == "trial" { item["freeTrialInfo"] = ["start": 0, "end": 30] }
            result = ["code": 200, "data": [item]]
        default: throw SourceFailure("TEST unexpected path: "+url.path, "test")
        }
        return (try JSONSerialization.data(withJSONObject: result), HTTPURLResponse(url: url, statusCode: 200, httpVersion: nil, headerFields: extra)!)
    }
}

@main struct NativeSourcesTests {
    static func main() async throws {
        if CommandLine.arguments.contains("--live") {
            let music = MusicSourceClient(session: [:], persist: false)
            let qr = try await music.request("qr", [:])
            try expect((qr["loginURL"] as? String)?.hasPrefix("https://music.163.com/login?codekey=") == true, "live QR generated")
            let check = try await music.request("check", [:])
            try expect(check["status"] as? String == "waiting", "live QR polling")
            print("PASS live native NetEase QR creation and polling (no account used or stored)")
            let (bytes, response) = try await sourceRequest(URL(string: "https://z-lib.gd/eapi/user/profile")!, headers: ["source": "android", "Accept": "application/json"])
            _ = try sourceJSON(bytes)
            print("PASS book source reachable with JSON, HTTP \(response.statusCode) (no account used)")
            return
        }
        let expected = try sourceJSON(Data(contentsOf: URL(fileURLWithPath: "native-build/crypto-fixture.json")))
        let object = expected["object"] as! SourceJSON
        let weapi = Dictionary(uniqueKeysWithValues: try MusicCrypto.weapi(object, secret: String(repeating: "a", count: 16)))
        let eapi = Dictionary(uniqueKeysWithValues: try MusicCrypto.eapi("/api/test", object))
        try expect(weapi == expected["weapi"] as? [String: String], "weapi parity with upstream AES + RSA")
        try expect(eapi == expected["eapi"] as? [String: String], "eapi parity with upstream")
        try expect(sourceString(NSNull()) == "", "null fields stay empty")
        try expect(sourceCookie(["safe": "yes", "bad": "a\r\nb", "x;z": "no"]) == "safe=yes", "header injection filtered")
        try expect(musicMediaURL("https://music.126.net.evil.example/x", audio: true).isEmpty, "media host boundary")
        try expect(musicMediaURL("http://m701.music.126.net/x", audio: true) == "https://m701.music.126.net/x", "HTTPS music URLs")
        for input in ["https://localhost/x", "https://127.0.0.1/x", "https://[::1]/x", "https://name:password@example.org/x", "file:///tmp/test", "https://example.org:123/x"] {
            try await rejected { _ = try bookFileURL(input, base: URL(string: "https://z-lib.gd/")!) }
        }
        try await rejected { try bookPublicHost("localhost") }
        for address: [UInt8] in [[127,0,0,1],[10,0,0,1],[192,168,1,2],[172,16,0,1],[169,254,1,1],[100,64,0,1]] {
            try expect(!bookIPv4Allowed(address, allowProxyDNS: true), "private network remains blocked with proxy support")
        }
        try expect(!bookIPv4Allowed([198,18,0,2]), "virtual DNS requires an API-issued file context")
        try expect(bookIPv4Allowed([198,18,0,2], allowProxyDNS: true), "VPN virtual DNS supported for API-issued files")
        try expect(bookIPv4Allowed([198,19,255,254], allowProxyDNS: true), "full virtual DNS range supported")
        try expect(bookIPv4Allowed([162,220,12,226]), "public CDN still works")
        let fixture = Fixture(), books = BookSourceClient(session: [:], persist: false, transport: Fixture().send)
        try await rejected("login_required") { _ = try await books.request("search", ["query": "test"]) }
        _ = try await books.request("connect", ["email": "fixture@example.org", "password": "fixture-only"])
        let search = try await books.request("search", ["query": "test"])
        try expect((search["books"] as? [SourceJSON])?.count == 1, "book search rows")
        let download = try await books.request("download", ["key": "123:abc"])
        try expect(download["extension"] as? String == "txt", "download format")
        try expect(Data(base64Encoded: download["base64"] as! String) != nil, "binary download bridge")
        _ = try await books.request("disconnect", [:])
        try await rejected("login_required") { _ = try await books.request("download", ["key": "123:abc"]) }
        let music = MusicSourceClient(session: [:], persist: false, transport: fixture.send)
        _ = try await music.request("qr", [:]); _ = try await music.request("check", [:])
        try await rejected("input") { _ = try await music.request("play", ["id": "12345678901234"]) }
        _ = try await music.request("playlists", [:])
        let tracks = try await music.request("tracks", ["id": "9"])
        let track = (tracks["items"] as! [SourceJSON])[0]
        try expect(track["id"] as? String == "12345678901234", "large music ID remains exact")
        let play = try await music.request("play", ["id": "12345678901234"])
        try expect(play["url"] as? String == "https://m701.music.126.net/fixture.mp3", "play uses weapi and HTTPS")
        fixture.mode = "trial"
        try await rejected("preview_only") { _ = try await music.request("play", ["id": "12345678901234"]) }
        fixture.mode = "expired"
        try await rejected("login_required") { _ = try await music.request("verify", [:]) }
        let status = try await music.request("status", [:])
        try expect(status["connected"] as? Bool == false, "expired session cleared")
        let interrupted = Fixture()
        interrupted.profileFailures = 1
        let resuming = MusicSourceClient(session: [:], persist: false, transport: interrupted.send)
        _ = try await resuming.request("qr", [:])
        try await rejected("source_network") { _ = try await resuming.request("check", [:]) }
        let resumed = try await resuming.request("check", [:])
        try expect(resumed["connected"] as? Bool == true, "authorized session survives a failed profile request")
        try expect(interrupted.requested.filter { $0.0.path == "/eapi/login/qrcode/client/login" }.count == 1, "one-time authorization is not exchanged twice")
        _ = try await resuming.request("disconnect", [:])
        let disconnected = try await resuming.request("check", [:])
        try expect(disconnected["status"] as? String == "expired", "disconnect clears pending QR authorization")
        print("PASS QR profile interruption resumes without rescanning or exchanging authorization twice")
        print("PASS native crypto parity, URL/cookie validation, book login/search/download, music QR/cookies/playlists/tracks/play, expired sessions and trial restrictions")
    }
}
