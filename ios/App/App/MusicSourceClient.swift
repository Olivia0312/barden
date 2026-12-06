import Foundation

func musicMediaURL(_ value: Any?, audio: Bool = false) -> String {
    guard let value = value as? String, var parts = URLComponents(string: value), ["https", "http"].contains(parts.scheme),
          parts.user == nil, parts.password == nil, parts.port == nil, let host = parts.host?.lowercased(),
          (audio ? ["music.126.net"] : ["music.126.net", "music.163.com"]).contains(where: { host == $0 || host.hasSuffix("."+$0) }) else { return "" }
    parts.scheme = "https"; return parts.url?.absoluteString ?? ""
}
func musicSong(_ song: SourceJSON) -> SourceJSON {
    let artists = song["ar"] as? [SourceJSON] ?? song["artists"] as? [SourceJSON] ?? []
    let album = song["al"] as? SourceJSON ?? song["album"] as? SourceJSON ?? [:]
    return ["id": sourceString(song["id"]), "name": String(sourceString(song["name"]).prefix(160)), "artist": String(artists.map { sourceString($0["name"]) }.joined(separator: " / ").prefix(240)), "cover": musicMediaURL(album["picUrl"]), "duration": ((song["dt"] as? Double ?? song["duration"] as? Double ?? 0)/1000).rounded()]
}

actor MusicSourceClient {
    private var cookies: [String: String]
    private var user: SourceJSON?
    private var playlists = Set<String>(), songs = Set<String>()
    private var qrKey: String?, qrExpiry = Date.distantPast, qrAuthorized = false
    private var generation = 0, busy = false
    private let transport: SourceTransport
    private let vaultKey: String
    private let persist: Bool
    init(session: SourceJSON? = nil, persist: Bool = true, scope: String = "", transport: @escaping SourceTransport = defaultSourceTransport) {
        let key = scope.isEmpty ? "music" : "music-"+scope
        self.vaultKey = key
        self.persist = persist; self.transport = transport
        let saved = session ?? SourceVault.read(key)
        cookies = saved["cookies"] as? [String: String] ?? [:]; user = saved["user"] as? SourceJSON
    }
    private func current(_ version: Int) throws { try Task.checkCancellation(); if version != generation { throw CancellationError() } }
    private func save() throws { if persist, let user { try SourceVault.write(vaultKey, ["cookies": cookies, "user": user]) } }
    private func close() { generation += 1; user = nil; cookies = [:]; playlists = []; songs = []; qrKey = nil; qrAuthorized = false; if persist { SourceVault.clear(vaultKey) } }
    private func call(_ path: String, data: SourceJSON = [:], eapi: Bool = false, version: Int) async throws -> SourceJSON {
        var data = data; data["e_r"] = false
        var jar = cookies
        let defaults = ["os": "pc", "appver": "3.1.17.204416", "osver": "Microsoft-Windows-10-Professional-build-19045-64bit", "channel": "netease", "__remember_me": "true", "WEVNSM": "1.0.0"]
        for (key, value) in defaults where jar[key] == nil { jar[key] = value }
        let nonce = UUID().uuidString.replacingOccurrences(of: "-", with: "").lowercased()
        if jar["_ntes_nuid"] == nil { jar["_ntes_nuid"] = nonce }
        if jar["NMTID"] == nil && !eapi { jar["NMTID"] = "00O"+nonce }
        let url: URL, body: Data
        var headers = ["Accept": "application/json", "Content-Type": "application/x-www-form-urlencoded", "Referer": "https://music.163.com", "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/124.0.0.0 Safari/537.36"]
        if eapi {
            var header = ["osver": jar["osver"]!, "deviceId": jar["deviceId"] ?? "", "os": jar["os"]!, "appver": jar["appver"]!, "versioncode": "140", "mobilename": "", "buildver": String(Int(Date().timeIntervalSince1970)), "resolution": "1920x1080", "__csrf": jar["__csrf"] ?? "", "channel": jar["channel"]!, "requestId": String(Int(Date().timeIntervalSince1970*1000))+"_"+String(Int.random(in: 0...9999))]
            for key in ["MUSIC_U", "MUSIC_A", "NMTID"] { if let value = jar[key] { header[key] = value } }
            data["header"] = header; body = sourceForm(try MusicCrypto.eapi(path, data)); headers["Cookie"] = sourceCookie(header)
            headers["User-Agent"] = "NeteaseMusic 9.0.90/5038 (iPhone; iOS 16.2; zh_CN)"
            url = URL(string: "https://interfacepc.music.163.com/eapi/"+path.dropFirst(5))!
        } else {
            data["csrf_token"] = jar["__csrf"] ?? ""; body = sourceForm(try MusicCrypto.weapi(data)); headers["Cookie"] = sourceCookie(jar)
            url = URL(string: "https://music.163.com/weapi/"+path.dropFirst(5))!
        }
        let (bytes, response) = try await transport(url, "POST", headers, body, 2*1024*1024, 25)
        try current(version)
        if response.statusCode == 429 { throw SourceFailure("网易云请求过于频繁，请稍后再试。", "rate_limit") }
        guard response.statusCode == 200 else { throw SourceFailure("网易云暂时无法连接，请稍后重试。", "source_network") }
        let result = try sourceJSON(bytes), code = result["code"] as? Int ?? 0
        if [301,302].contains(code) { close(); throw SourceFailure("网易云登录已过期，请重新连接。", "login_required") }
        if [-460,-462].contains(code) { throw SourceFailure("网易云暂时限制了这次请求，请稍后再试。", "source_restricted") }
        guard code == 200 || (path.contains("/qrcode/") && [800,801,802,803].contains(code)) else { throw SourceFailure("网易云暂时无法完成这个请求，请稍后重试。", "source_rejected") }
        if let raw = response.value(forHTTPHeaderField: "Set-Cookie") {
            let separate = raw.replacingOccurrences(of: ",(?=\\s*[^\\s,;=]+=)", with: "\n", options: .regularExpression)
            for line in separate.components(separatedBy: "\n") {
                for cookie in HTTPCookie.cookies(withResponseHeaderFields: ["Set-Cookie": line], for: url) {
                    if cookie.expiresDate.map({ $0 <= Date() }) == true || cookie.value.isEmpty { jar.removeValue(forKey: cookie.name) }
                    else { jar[cookie.name] = cookie.value }
                }
            }
        }
        cookies = jar; try save(); return result
    }
    private func profile(_ version: Int) async throws -> SourceJSON {
        let response = try await call("/api/w/nuser/account/get", version: version)
        guard let profile = response["profile"] as? SourceJSON, let id = profile["userId"] else { close(); throw SourceFailure("网易云登录已过期，请重新连接。", "login_required") }
        let next: SourceJSON = ["id": sourceString(id), "name": String(sourceString(profile["nickname"]).prefix(80))]
        try current(version); user = next; try save(); return next
    }
    func request(_ action: String, _ data: SourceJSON) async throws -> SourceJSON {
        if action == "status" { return ["connected": user != nil, "user": user as Any? ?? NSNull(), "provider": "网易云音乐"] }
        if action == "disconnect" { close(); return ["connected": false] }
        if busy { throw SourceFailure("上一项请求还未完成，请稍候。", "busy") }
        busy = true; defer { busy = false }; let version = generation
        if action == "qr" {
            guard user == nil else { throw SourceFailure("已连接网易云，请先断开再切换账号。", "connected") }
            cookies = [:]; qrKey = nil; qrAuthorized = false
            let response = try await call("/api/login/qrcode/unikey", data: ["type": 3], eapi: true, version: version)
            guard let key = response["unikey"] as? String ?? (response["data"] as? SourceJSON)?["unikey"] as? String, !key.isEmpty else { throw SourceFailure("暂时无法生成二维码，请重试。") }
            try current(version); qrKey = key; qrExpiry = Date().addingTimeInterval(180)
            return ["loginURL": "https://music.163.com/login?codekey="+(key.addingPercentEncoding(withAllowedCharacters: .alphanumerics) ?? ""), "status": "waiting", "expiresIn": 180]
        }
        if action == "check" {
            if let user { return ["connected": true, "user": user] }
            // Code 803 already supplied the authorized session cookies. If the
            // subsequent profile request was interrupted, retry that request,
            // not the one-time QR authorization exchange.
            if qrAuthorized {
                let profile = try await profile(version); qrKey = nil; qrAuthorized = false
                return ["connected": true, "user": profile]
            }
            guard let key = qrKey, qrExpiry > Date() else { return ["status": "expired"] }
            let response = try await call("/api/login/qrcode/client/login", data: ["key": key, "type": 3], eapi: true, version: version)
            let code = response["code"] as? Int ?? 0
            if code == 803 {
                qrAuthorized = true
                let profile = try await profile(version); qrKey = nil; qrAuthorized = false
                return ["connected": true, "user": profile]
            }
            if code == 800 { qrKey = nil; return ["status": "expired"] }
            return ["status": code == 802 ? "confirm" : "waiting"]
        }
        guard let user else { throw SourceFailure("请先连接网易云账号。", "login_required") }
        if action == "verify" { return ["connected": true, "user": try await profile(version)] }
        let offset = data["offset"] as? Int ?? 0, id = data["id"] as? String ?? ""
        guard (0...100000).contains(offset) else { throw SourceFailure("列表位置无效。", "input") }
        if action == "playlists" {
            let response = try await call("/api/user/playlist", data: ["uid": sourceString(user["id"]), "limit": 30, "offset": offset, "includeVideo": false], version: version)
            let items = (response["playlist"] as? [SourceJSON] ?? []).prefix(30).map { item -> SourceJSON in
                let id = sourceString(item["id"]); playlists.insert(id)
                return ["id": id, "name": String(sourceString(item["name"]).prefix(160)), "cover": musicMediaURL(item["coverImgUrl"]), "count": item["trackCount"] as? Int ?? 0]
            }
            return ["items": items, "more": response["more"] as? Bool ?? false]
        }
        if action == "tracks" {
            guard playlists.contains(id) else { throw SourceFailure("请先选择自己的歌单。", "input") }
            let response = try await call("/api/v6/playlist/detail", data: ["id": id, "n": 100000, "s": 0], version: version)
            let all = (response["playlist"] as? SourceJSON)?["trackIds"] as? [SourceJSON] ?? []
            let ids = all.dropFirst(offset).prefix(50).compactMap { $0["id"] as? NSNumber }
            if ids.isEmpty { return ["items": [SourceJSON](), "more": false, "total": all.count] }
            let detail = try await call("/api/v3/song/detail", data: ["c": try sourceJSONText(ids.map { ["id": $0] }), "ids": try sourceJSONText(ids)], version: version)
            let rows = detail["songs"] as? [SourceJSON] ?? []
            var lookup: [String: SourceJSON] = [:]; for row in rows { lookup[sourceString(row["id"])] = row }
            let items = ids.compactMap { lookup[$0.stringValue] }.map(musicSong)
            for item in items { songs.insert(sourceString(item["id"])) }
            return ["items": items, "more": offset+50 < all.count, "total": all.count, "nextOffset": offset+50]
        }
        if action == "play" {
            guard songs.contains(id), let number = Int64(id) else { throw SourceFailure("请先从歌单中选择歌曲。", "input") }
            let response = try await call("/api/song/enhance/player/url/v1", data: ["ids": "[\(number)]", "level": "standard", "encodeType": "mp3"], version: version)
            let item = (response["data"] as? [SourceJSON] ?? []).first { sourceString($0["id"]) == id } ?? [:]
            if let trial = item["freeTrialInfo"], !(trial is NSNull) { throw SourceFailure("这首歌目前只能试听，请在网易云中确认会员或购买状态。", "preview_only") }
            let url = musicMediaURL(item["url"], audio: true)
            guard !url.isEmpty else { throw SourceFailure("这首歌暂时无法播放，可能需要会员、购买或受地区限制。", "unavailable") }
            return ["url": url, "expiresIn": item["expi"] as? Int ?? 1200]
        }
        throw SourceFailure("找不到此功能。", "input")
    }
}
