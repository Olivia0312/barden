import Foundation
import Security
import CommonCrypto
import CryptoKit

typealias SourceJSON = [String: Any]

struct SourceFailure: LocalizedError {
    let message: String
    let code: String
    init(_ message: String, _ code: String = "source_unavailable") { self.message = message; self.code = code }
    var errorDescription: String? { message }
}

func sourceString(_ value: Any?) -> String { guard let value, !(value is NSNull) else { return "" }; return String(describing: value) }
func sourceJSON(_ data: Data) throws -> SourceJSON {
    guard let object = try? JSONSerialization.jsonObject(with: data) as? SourceJSON else {
        throw SourceFailure("服务返回的内容无法识别，请稍后重试。", "source_response")
    }
    return object
}
func sourceJSONText(_ value: Any) throws -> String {
    String(decoding: try JSONSerialization.data(withJSONObject: value, options: [.sortedKeys, .withoutEscapingSlashes]), as: UTF8.self)
}
func sourceForm(_ pairs: [(String, String)]) -> Data {
    let safe = CharacterSet(charactersIn: "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-._~")
    return Data(pairs.map { ($0.0.addingPercentEncoding(withAllowedCharacters: safe) ?? "") + "=" + ($0.1.addingPercentEncoding(withAllowedCharacters: safe) ?? "") }.joined(separator: "&").utf8)
}
func sourceCookie(_ cookies: [String: String]) -> String {
    cookies.filter { !$0.key.contains(where: { ";\r\n=".contains($0) }) && !$0.value.contains(where: { ";\r\n".contains($0) }) }
        .sorted { $0.key < $1.key }.map { "\($0.key)=\($0.value)" }.joined(separator: "; ")
}

// Tokens stay in a device-only Keychain item. Passwords are never persisted.
enum SourceVault {
    static func query(_ name: String) -> [String: Any] {
        [kSecClass as String: kSecClassGenericPassword, kSecAttrService as String: "com.barden.personal.sources", kSecAttrAccount as String: name]
    }
    static func read(_ name: String) -> SourceJSON {
        var q = query(name); q[kSecReturnData as String] = true; q[kSecMatchLimit as String] = kSecMatchLimitOne
        var result: CFTypeRef?
        guard SecItemCopyMatching(q as CFDictionary, &result) == errSecSuccess, let data = result as? Data else { return [:] }
        return (try? sourceJSON(data)) ?? [:]
    }
    static func write(_ name: String, _ value: SourceJSON) throws {
        let data = try JSONSerialization.data(withJSONObject: value)
        let attributes: [String: Any] = [kSecValueData as String: data, kSecAttrAccessible as String: kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly]
        var status = SecItemUpdate(query(name) as CFDictionary, attributes as CFDictionary)
        if status == errSecItemNotFound {
            status = SecItemAdd(query(name).merging(attributes) { _, new in new } as CFDictionary, nil)
        }
        guard status == errSecSuccess else { throw SourceFailure("无法安全保存登录状态，请解锁手机后重试。", "secure_storage") }
    }
    static func clear(_ name: String) { SecItemDelete(query(name) as CFDictionary) }
}

// Every request has its own ephemeral session. No cookies, passwords, or response
// bodies are written to URL caches, shared cookie storage, or console logs.
final class BoundedTransfer: NSObject, URLSessionDataDelegate, @unchecked Sendable {
    let limit: Int
    private let lock = NSLock()
    private var continuation: CheckedContinuation<(Data, HTTPURLResponse), Error>?
    private var session: URLSession?
    private var task: URLSessionDataTask?
    private var result = Data()
    private var response: HTTPURLResponse?
    private var cancelled = false
    init(limit: Int) { self.limit = limit }
    func run(_ request: URLRequest) async throws -> (Data, HTTPURLResponse) {
        try await withTaskCancellationHandler(operation: {
            try await withCheckedThrowingContinuation { continuation in
                lock.lock()
                if cancelled { lock.unlock(); continuation.resume(throwing: CancellationError()); return }
                self.continuation = continuation
                let configuration = URLSessionConfiguration.ephemeral
                configuration.httpCookieStorage = nil; configuration.httpShouldSetCookies = false
                configuration.urlCache = nil; configuration.requestCachePolicy = .reloadIgnoringLocalCacheData
                configuration.timeoutIntervalForRequest = request.timeoutInterval
                configuration.timeoutIntervalForResource = request.timeoutInterval
                let session = URLSession(configuration: configuration, delegate: self, delegateQueue: nil)
                self.session = session; let task = session.dataTask(with: request); self.task = task
                lock.unlock(); task.resume()
            }
        }, onCancel: { self.cancel() })
    }
    func cancel() {
        lock.lock(); cancelled = true; let task = self.task; lock.unlock()
        task?.cancel(); finish(.failure(CancellationError()))
    }
    private func finish(_ outcome: Result<(Data, HTTPURLResponse), Error>) {
        lock.lock(); let callback = continuation; continuation = nil; let session = self.session; self.session = nil; task = nil; lock.unlock()
        callback?.resume(with: outcome); session?.invalidateAndCancel()
    }
    func urlSession(_ session: URLSession, task: URLSessionTask, willPerformHTTPRedirection response: HTTPURLResponse, newRequest request: URLRequest, completionHandler: @escaping (URLRequest?) -> Void) { completionHandler(nil) }
    func urlSession(_ session: URLSession, dataTask: URLSessionDataTask, didReceive response: URLResponse, completionHandler: @escaping (URLSession.ResponseDisposition) -> Void) {
        guard let http = response as? HTTPURLResponse else { completionHandler(.cancel); finish(.failure(SourceFailure("网络响应无效。"))); return }
        if response.expectedContentLength > Int64(limit) { completionHandler(.cancel); finish(.failure(SourceFailure("文件超过大小限制。", "too_large"))); return }
        self.response = http; completionHandler(.allow)
    }
    func urlSession(_ session: URLSession, dataTask: URLSessionDataTask, didReceive data: Data) {
        if result.count + data.count > limit { dataTask.cancel(); finish(.failure(SourceFailure("文件超过大小限制。", "too_large"))); return }
        result.append(data)
    }
    func urlSession(_ session: URLSession, task: URLSessionTask, didCompleteWithError error: Error?) {
        if let error { finish(.failure(error)); return }
        guard let response else { finish(.failure(SourceFailure("连接中断，请重试。"))); return }
        finish(.success((result, response)))
    }
}

func sourceRequest(_ url: URL, method: String = "GET", headers: [String: String] = [:], body: Data? = nil, limit: Int = 2*1024*1024, timeout: TimeInterval = 25) async throws -> (Data, HTTPURLResponse) {
    guard url.scheme == "https", url.user == nil, url.password == nil, url.port == nil || url.port == 443 else { throw SourceFailure("服务地址无效。", "source_address") }
    var request = URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: timeout)
    request.httpMethod = method; request.httpBody = body; request.allHTTPHeaderFields = headers
    do { return try await BoundedTransfer(limit: limit).run(request) }
    catch is CancellationError { throw CancellationError() }
    catch let failure as SourceFailure { throw failure }
    catch let error as URLError {
        if error.code == .cancelled { throw CancellationError() }
        if error.code == .timedOut { throw SourceFailure("连接超时，请稍后重试。", "source_timeout") }
        throw SourceFailure("手机暂时无法连接该服务，请检查网络后重试。", "source_network")
    }
}

// Protocol-compatible Swift port of NeteaseCloudMusicApi util/crypto.js.
// Upstream MIT notices are bundled at assets/licenses/NeteaseCloudMusicApi.txt.
typealias SourceTransport = (URL, String, [String: String], Data?, Int, TimeInterval) async throws -> (Data, HTTPURLResponse)
let defaultSourceTransport: SourceTransport = { url, method, headers, body, limit, timeout in
    try await sourceRequest(url, method: method, headers: headers, body: body, limit: limit, timeout: timeout)
}

enum MusicCrypto {
    static let iv = "0102030405060708"
    static func aes(_ text: String, key: String, ecb: Bool = false) throws -> Data {
        let input = Data(text.utf8), secret = Data(key.utf8), iv = Data(iv.utf8)
        var output = Data(count: input.count + kCCBlockSizeAES128), count = 0
        let capacity = output.count
        let result = output.withUnsafeMutableBytes { out in input.withUnsafeBytes { data in secret.withUnsafeBytes { key in iv.withUnsafeBytes { iv in
            CCCrypt(CCOperation(kCCEncrypt), CCAlgorithm(kCCAlgorithmAES), CCOptions(kCCOptionPKCS7Padding | (ecb ? kCCOptionECBMode : 0)), key.baseAddress, secret.count, ecb ? nil : iv.baseAddress, data.baseAddress, input.count, out.baseAddress, capacity, &count)
        }}}}
        guard result == kCCSuccess else { throw SourceFailure("无法创建音乐请求，请重试。", "crypto") }
        output.count = count; return output
    }
    static func weapi(_ object: SourceJSON, secret supplied: String? = nil) throws -> [(String, String)] {
        let alphabet = Array("abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789")
        let secret = supplied ?? String((0..<16).map { _ in alphabet.randomElement()! })
        let first = try aes(sourceJSONText(object), key: "0CoJUm6Qyw8W8jud").base64EncodedString()
        let params = try aes(first, key: secret).base64EncodedString()
        // Standard 1024-bit public key used by the upstream weapi protocol.
        let spki = Data(base64Encoded: "MIGfMA0GCSqGSIb3DQEBAQUAA4GNADCBiQKBgQDgtQn2JZ34ZC28NWYpAUd98iZ37BUrX/aKzmFbt7clFSs6sXqHauqKWqdtLkF2KexO40H1YTX8z2lSgBBOAxLsvaklV8k4cBFK9snQXE9/DDaFt6Rr7iVZMldczhC0JNgTz+SHXT6CBHuX3e9SdB1Ua44oncaTWz7OBGLbCiK45wIDAQAB")!
        let attributes: [String: Any] = [kSecAttrKeyType as String: kSecAttrKeyTypeRSA, kSecAttrKeyClass as String: kSecAttrKeyClassPublic, kSecAttrKeySizeInBits as String: 1024]
        // SecKey expects the PKCS#1 sequence inside the SPKI bit string.
        guard let key = SecKeyCreateWithData(spki.dropFirst(22) as CFData, attributes as CFDictionary, nil) else { throw SourceFailure("音乐请求初始化失败。", "crypto") }
        let reversed = Data(secret.reversed().map { UInt8(String($0).utf8.first!) })
        let block = Data(repeating: 0, count: 128-reversed.count) + reversed
        guard let encrypted = SecKeyCreateEncryptedData(key, .rsaEncryptionRaw, block as CFData, nil) as Data? else { throw SourceFailure("音乐请求初始化失败。", "crypto") }
        return [("params", params), ("encSecKey", encrypted.map { String(format: "%02x", $0) }.joined())]
    }
    static func eapi(_ path: String, _ object: SourceJSON) throws -> [(String, String)] {
        let text = try sourceJSONText(object)
        let digest = Insecure.MD5.hash(data: Data("nobody\(path)use\(text)md5forencrypt".utf8)).map { String(format: "%02x", $0) }.joined()
        let data = try aes("\(path)-36cd479b6b5-\(text)-36cd479b6b5-\(digest)", key: "e82ckenh8dichen8", ecb: true)
        return [("params", data.map { String(format: "%02X", $0) }.joined())]
    }
}
