import Foundation
import Darwin

func bookFileURL(_ value: String, base: URL) throws -> URL {
    guard value.count <= 8192, !value.contains("\\"), !value.unicodeScalars.contains(where: { $0.value < 32 || $0.value == 127 }),
          let url = URL(string: value, relativeTo: base)?.absoluteURL,
          var parts = URLComponents(url: url, resolvingAgainstBaseURL: true),
          ["https", "http"].contains(parts.scheme), parts.user == nil, parts.password == nil,
          parts.port == nil || parts.port == (parts.scheme == "https" ? 443 : 80),
          let host = parts.host?.lowercased(), host.count <= 253, host.contains("."),
          host.range(of: "^[a-z0-9][a-z0-9.-]*[a-z]$", options: .regularExpression) != nil,
          !["localhost", "local", "internal", "home", "lan"].contains(host.split(separator: ".").last.map(String.init) ?? "") else {
        throw SourceFailure("书源返回的文件地址无效，请换一个版本重试。", "download_address")
    }
    parts.scheme = "https"; parts.port = nil; parts.fragment = nil
    guard let target = parts.url else { throw SourceFailure("文件地址无效。", "download_address") }
    return target
}
func bookIPv4Allowed(_ bytes: [UInt8], allowProxyDNS: Bool = false) -> Bool {
    guard bytes.count == 4 else { return false }
    let a = Int(bytes[0]), b = Int(bytes[1])
    // VPN DNS can assign 198.18.0.0/15 virtual addresses. Only API-issued file
    // transfers opt in; URLSession still validates HTTPS for the original host.
    if a == 198 && (18...19).contains(b) { return allowProxyDNS }
    return !(a == 0 || a == 10 || a == 127 || a >= 224 || (a == 169 && b == 254) || (a == 172 && (16...31).contains(b)) || (a == 192 && b == 168) || (a == 100 && (64...127).contains(b)))
}
func bookPublicHost(_ host: String, allowProxyDNS: Bool = false) throws {
    var hints = addrinfo(); hints.ai_socktype = SOCK_STREAM
    var addresses: UnsafeMutablePointer<addrinfo>?
    guard getaddrinfo(host, "443", &hints, &addresses) == 0, let first = addresses else { throw SourceFailure("手机暂时无法解析图书文件地址，请检查网络。", "download_dns") }
    defer { freeaddrinfo(first) }
    var current: UnsafeMutablePointer<addrinfo>? = first
    while let item = current {
        let info = item.pointee
        var allowed = false
        if info.ai_family == AF_INET, let raw = info.ai_addr {
            let address = UnsafeRawPointer(raw).assumingMemoryBound(to: sockaddr_in.self).pointee.sin_addr
            let bytes = withUnsafeBytes(of: address) { Array($0) }
            if bytes[0] == 198 && (18...19).contains(bytes[1]) && !allowProxyDNS { throw SourceFailure("网络代理使用了虚拟文件地址。", "download_proxy_dns") }
            allowed = bookIPv4Allowed(bytes, allowProxyDNS: allowProxyDNS)
        } else if info.ai_family == AF_INET6, let raw = info.ai_addr {
            let address = UnsafeRawPointer(raw).assumingMemoryBound(to: sockaddr_in6.self).pointee.sin6_addr
            let bytes = withUnsafeBytes(of: address) { Array($0) }
            allowed = bytes[0] & 0xe0 == 0x20
            if Array(bytes.prefix(12)) == [0,0x64,0xff,0x9b,0,0,0,0,0,0,0,0] || Array(bytes.prefix(12)) == [0,0,0,0,0,0,0,0,0,0,0xff,0xff] { allowed = bookIPv4Allowed(Array(bytes.suffix(4)), allowProxyDNS: allowProxyDNS) }
        }
        if !allowed { throw SourceFailure("书源返回了不可用的文件地址。", "download_address") }
        current = info.ai_next
    }
}

actor BookSourceClient {
    let host = "z-lib.gd"
    private var cookies: [String: String]
    private var books: [String: SourceJSON] = [:]
    private var order: [String] = []
    private var generation = 0
    private var busy = false
    private let transport: SourceTransport
    private let vaultKey: String
    private let persist: Bool
    init(session: SourceJSON? = nil, persist: Bool = true, scope: String = "", transport: @escaping SourceTransport = defaultSourceTransport) {
        let key = scope.isEmpty ? "books" : "books-"+scope
        self.vaultKey = key
        cookies = (session ?? SourceVault.read(key))["cookies"] as? [String: String] ?? [:]
        self.persist = persist; self.transport = transport
    }
    private var connected: Bool { cookies["remix_userid"] != nil && cookies["remix_userkey"] != nil }
    private func current(_ value: Int) throws { try Task.checkCancellation(); if generation != value { throw CancellationError() } }
    private func api(_ path: String, fields: [(String, String)]? = nil, auth: [String: String]) async throws -> SourceJSON {
        let headers = ["User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/110.0.0.0 Safari/537.36", "source": "android", "Accept": "application/json", "Content-Type": "application/x-www-form-urlencoded", "Cookie": sourceCookie(auth)]
        let (bytes, response) = try await transport(URL(string: "https://\(host)\(path)")!, fields == nil ? "GET" : "POST", headers, fields.map(sourceForm), 2*1024*1024, 25)
        if response.statusCode == 429 { throw SourceFailure("书源请求过于频繁或额度已用完，请稍后再试。", "quota") }
        let result = try sourceJSON(bytes)
        if result["success"] as? Bool == false || result["success"] as? Int == 0 {
            let message = sourceString(result["error"]).lowercased()
            if path.hasPrefix("/eapi/book/"), [401,403].contains(response.statusCode) || message.contains("authorization failed") {
                cookies = [:]; books = [:]; order = []; if persist { SourceVault.clear(vaultKey) }
                throw SourceFailure("书源登录已失效，请重新连接。", "source_auth")
            }
            if message.contains("incorrect email or password") { throw SourceFailure("邮箱或密码不正确，请重新填写。", "source_auth") }
            if message.contains("authorization failed") { throw SourceFailure("书源暂不接受直接密码登录，请使用网页中的登录凭证连接。", "browser_login_required") }
            if [401,403].contains(response.statusCode) { throw SourceFailure("书源登录已失效，请重新连接。", "source_auth") }
            throw SourceFailure("书源未接受请求，请检查账号、下载额度或稍后重试。", "source_rejected")
        }
        guard response.statusCode == 200 else { throw SourceFailure("书源暂时没有响应，请稍后重试。") }
        return result
    }
    func request(_ action: String, _ fields: SourceJSON) async throws -> SourceJSON {
        if action == "status" { return ["connected": connected, "provider": "Z-Library", "host": host, "canConnect": true] }
        if action == "disconnect" { generation += 1; cookies = [:]; books = [:]; order = []; if persist { SourceVault.clear(vaultKey) }; return ["connected": false] }
        let version = generation
        if action != "cover" { if busy { throw SourceFailure("上一项请求还未完成，请稍候。", "busy") }; busy = true }
        defer { if action != "cover" { busy = false } }
        if action == "connect" {
            let tokenMode = fields["mode"] as? String == "token"
            let keys = tokenMode ? ["userId", "userKey"] : ["email", "password"]
            guard keys.allSatisfy({ let value = fields[$0] as? String ?? ""; return !value.isEmpty && value.count <= 512 && !value.contains("\r") && !value.contains("\n") }) else { throw SourceFailure("请填写完整的书源账号信息。", "input") }
            let result: SourceJSON
            if tokenMode {
                result = try await api("/eapi/user/profile", auth: ["siteLanguageV2": "en", "remix_userid": sourceString(fields["userId"]), "remix_userkey": sourceString(fields["userKey"])])
            } else {
                result = try await api("/eapi/user/login", fields: [("email", sourceString(fields["email"])), ("password", sourceString(fields["password"]))], auth: ["siteLanguageV2": "en"])
            }
            try current(version)
            guard let user = result["user"] as? SourceJSON, let key = user["remix_userkey"] as? String, !key.isEmpty, !sourceString(user["id"]).isEmpty else { throw SourceFailure("登录响应不完整，请重新连接。", "source_auth") }
            let next = ["siteLanguageV2": "en", "remix_userid": sourceString(user["id"]), "remix_userkey": key]
            if persist { try SourceVault.write(vaultKey, ["cookies": next]) }; cookies = next
            books = [:]; order = []; return ["connected": true, "provider": "Z-Library"]
        }
        guard connected else { throw SourceFailure("请先连接书源账号。", "login_required") }
        if action == "search" {
            let query = (fields["query"] as? String ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
            let format = fields["format"] as? String ?? "", language = fields["language"] as? String ?? "", page = fields["page"] as? Int ?? 1
            guard !query.isEmpty, query.count <= 200, ["", "epub", "txt"].contains(format), ["", "chinese", "english"].contains(language), (1...100).contains(page) else { throw SourceFailure("请检查关键词和筛选条件。", "input") }
            var body = [("message", query), ("page", String(page)), ("limit", "12")]
            body += (format.isEmpty ? ["epub", "txt"] : [format]).map { ("extensions[]", $0) }
            if !language.isEmpty { body.append(("languages", language)) }
            let result = try await api("/eapi/book/search", fields: body, auth: cookies); try current(version)
            guard let rows = result["books"] as? [SourceJSON] else { throw SourceFailure("无法读取搜索结果，请稍后重试。") }
            var visible: [SourceJSON] = []
            for row in rows.prefix(12) {
                let id = sourceString(row["id"]), hash = sourceString(row["hash"]), ext = sourceString(row["extension"]).lowercased(), key = id+":"+hash
                guard ["txt", "epub"].contains(ext), id.range(of: "^[0-9]{1,20}$", options: .regularExpression) != nil, hash.range(of: "^[a-zA-Z0-9_-]{1,128}$", options: .regularExpression) != nil else { continue }
                books[key] = row; order.removeAll { $0 == key }; order.append(key)
                var item: SourceJSON = ["key": key, "sourceId": "zlibrary:"+key, "extension": ext]
                for name in ["title", "author", "publisher", "year", "language", "filesizeString"] { item[name] = String(sourceString(row[name]).prefix(500)) }
                item["cover"] = sourceString(row["cover"]).isEmpty ? "" : "/api/books/cover?key="+key.addingPercentEncoding(withAllowedCharacters: .alphanumerics)!
                visible.append(item)
            }
            while order.count > 240 { books.removeValue(forKey: order.removeFirst()) }
            return ["books": visible, "page": page, "hasMore": rows.count >= 12]
        }
        guard let key = fields["key"] as? String, let book = books[key] else { throw SourceFailure("搜索结果已过期，请重新搜索。", "expired") }
        if action == "cover" {
            let data = try await file(sourceString(book["cover"]), authenticated: false, limit: 2*1024*1024, seconds: 20); try current(version)
            let bytes = [UInt8](data.prefix(12)), mime: String
            if bytes.starts(with: [137,80,78,71,13,10,26,10]) { mime = "image/png" }
            else if bytes.starts(with: [255,216,255]) { mime = "image/jpeg" }
            else if String(decoding: bytes.prefix(6), as: UTF8.self).hasPrefix("GIF8") { mime = "image/gif" }
            else if String(decoding: bytes.prefix(4), as: UTF8.self) == "RIFF", String(decoding: bytes.suffix(4), as: UTF8.self) == "WEBP" { mime = "image/webp" }
            else { throw SourceFailure("封面暂不可用。", "cover_format") }
            return ["base64": data.base64EncodedString(), "mime": mime]
        }
        if action == "download" {
            let id = sourceString(book["id"]), hash = sourceString(book["hash"])
            let response = try await api("/eapi/book/\(id)/\(hash)/file", auth: cookies); try current(version)
            guard let info = response["file"] as? SourceJSON, let link = info["downloadLink"] as? String else { throw SourceFailure("书源没有提供下载文件，请检查下载额度。", "quota") }
            let ext = sourceString(info["extension"]).lowercased()
            guard ["epub", "txt"].contains(ext) else { throw SourceFailure("当前支持 TXT 和无 DRM 的 EPUB。", "format") }
            let data = try await file(link, authenticated: true, limit: 15*1024*1024, seconds: 90); try current(version)
            let prefix = String(decoding: data.prefix(100), as: UTF8.self).trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
            guard !data.isEmpty, !prefix.hasPrefix("<!doctype html"), !prefix.hasPrefix("<html"), ext != "epub" || data.starts(with: [80,75]) else { throw SourceFailure("下载内容不是有效的图书，请换一个版本重试。", "format") }
            return ["base64": data.base64EncodedString(), "extension": ext, "mime": ext == "epub" ? "application/epub+zip" : "text/plain"]
        }
        throw SourceFailure("找不到此功能。", "input")
    }
#if DEBUG
    // Explicit, developer-triggered diagnostic. Contains no account data, tokens,
    // book titles, paths or signed URLs; never runs during ordinary app use.
    func checkCoverConnection() async -> SourceJSON {
        var report: SourceJSON = ["connected": connected]
        guard connected else { return report }
        do {
            let result = try await request("search", ["query": "检察官的提案"])
            let items = result["books"] as? [SourceJSON] ?? []
            report["resultCount"] = items.count
            var checks: [SourceJSON] = []
            for item in items.prefix(3) {
                let key = sourceString(item["key"]), link = sourceString(books[key]?["cover"])
                var check: SourceJSON = ["hasCover": !link.isEmpty]
                if let url = try? bookFileURL(link, base: URL(string: "https://\(host)/")!), !link.isEmpty {
                    check["host"] = url.host ?? ""
                    do { try bookPublicHost(url.host!); check["publicDNS"] = true }
                    catch let failure as SourceFailure { check["dnsError"] = failure.code }
                    catch { check["dnsError"] = "unknown" }
                    do {
                        let cover = try await request("cover", ["key": key])
                        check["mime"] = cover["mime"]
                        check["bytes"] = Data(base64Encoded: sourceString(cover["base64"]))?.count ?? 0
                    } catch let failure as SourceFailure { check["coverError"] = failure.code }
                    catch { check["coverError"] = "unknown" }
                }
                checks.append(check)
            }
            report["covers"] = checks
            if let first = items.first {
                do {
                    let file = try await request("download", ["key": sourceString(first["key"])])
                    report["download"] = ["bytes": Data(base64Encoded: sourceString(file["base64"]))?.count ?? 0, "extension": sourceString(file["extension"])]
                } catch let failure as SourceFailure { report["downloadError"] = failure.code }
                catch { report["downloadError"] = "unknown" }
            }
        } catch let failure as SourceFailure { report["searchError"] = failure.code }
        catch { report["searchError"] = "unknown" }
        return report
    }
#endif
    private func file(_ link: String, authenticated: Bool, limit: Int, seconds: TimeInterval) async throws -> Data {
        let deadline = Date().addingTimeInterval(seconds)
        var url = try bookFileURL(link, base: URL(string: "https://\(host)/")!), visited = Set<String>()
        for _ in 0..<4 {
            try Task.checkCancellation(); guard deadline > Date(), visited.insert(url.absoluteString).inserted else { throw SourceFailure("文件下载超时或跳转过多，请重试。", "download_timeout") }
            // File URLs can only originate from this source's cached search/API
            // responses, never from a user-supplied URL. Preserve proxy routing.
            try bookPublicHost(url.host!, allowProxyDNS: true)
            var headers = ["Accept": "*/*", "User-Agent": "Mozilla/5.0", "Accept-Encoding": "identity"]
            if authenticated && url.host == host { headers["Cookie"] = sourceCookie(cookies) }
            let (data, response) = try await transport(url, "GET", headers, nil, limit, max(1, deadline.timeIntervalSinceNow))
            if [301,302,303,307,308].contains(response.statusCode), let target = response.value(forHTTPHeaderField: "Location") { url = try bookFileURL(target, base: url); continue }
            guard response.statusCode == 200 else { throw SourceFailure("文件链接已失效或暂不可用，请重新搜索后重试。", "download_unavailable") }
            guard !["text/html", "application/xhtml+xml"].contains(response.mimeType ?? "") else { throw SourceFailure("书源返回了网页而非图书，请换一个版本。", "download_html") }
            return data
        }
        throw SourceFailure("文件地址跳转过多，请重试。", "download_redirect")
    }
}
