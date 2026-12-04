import UIKit
import CoreImage.CIFilterBuiltins
import Capacitor
import CryptoKit

final class BardenViewController: CAPBridgeViewController {
    override func capacitorDidLoad() { bridge?.registerPluginInstance(BardenSourcesPlugin()) }
}

@objc(BardenSourcesPlugin)
public final class BardenSourcesPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "BardenSourcesPlugin"
    public let jsName = "BardenSources"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "request", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "cancel", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "shareLoginQR", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "shareBackup", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "accountRequest", returnType: CAPPluginReturnPromise)
    ]
    private var books = BookSourceClient(), music = MusicSourceClient()
    private var accountScope = ""
    private var tasks: [String: Task<Void, Never>] = [:]
    private var lastQRCode: UIImage?

    @objc func request(_ call: CAPPluginCall) {
        let provider = call.getString("provider") ?? "", action = call.getString("action") ?? "", id = call.getString("requestId") ?? ""
        guard ["books", "music"].contains(provider), !id.isEmpty, id.count <= 80 else { call.reject("请求无效。", "input"); return }
        let data: SourceJSON = call.getObject("data") ?? [:]
        DispatchQueue.main.async {
            guard self.tasks[id] == nil, self.tasks.count < 20 else { call.reject("请求过于频繁，请稍候。", "busy"); return }
            self.tasks[id] = Task { @MainActor in
                defer { self.tasks.removeValue(forKey: id) }
                do {
                    var result = try await (provider == "books" ? self.books.request(action, data) : self.music.request(action, data))
                    try Task.checkCancellation()
                    if provider == "music", action == "qr", let url = result.removeValue(forKey: "loginURL") as? String {
                        let filter = CIFilter.qrCodeGenerator(); filter.message = Data(url.utf8); filter.correctionLevel = "M"
                        guard let output = filter.outputImage?.transformed(by: CGAffineTransform(scaleX: 8, y: 8)), let cgImage = CIContext().createCGImage(output, from: output.extent) else { throw SourceFailure("暂时无法生成二维码，请重试。") }
                        let size = CGSize(width: cgImage.width + 32, height: cgImage.height + 32)
                        let format = UIGraphicsImageRendererFormat(); format.scale = 1; format.opaque = true
                        let image = UIGraphicsImageRenderer(size: size, format: format).image { context in
                            UIColor.white.setFill(); context.fill(CGRect(origin: .zero, size: size))
                            context.cgContext.interpolationQuality = .none
                            UIImage(cgImage: cgImage).draw(at: CGPoint(x: 16, y: 16))
                        }
                        guard let bytes = image.pngData() else { throw SourceFailure("暂时无法生成二维码，请重试。") }
                        self.lastQRCode = image; result["image"] = "data:image/png;base64,"+bytes.base64EncodedString()
                    }
                    if provider == "music", action == "disconnect" { self.lastQRCode = nil }
                    call.resolve(result)
                } catch is CancellationError { call.reject("请求已取消。", "cancelled") }
                catch let error as SourceFailure { call.reject(error.message, error.code) }
                catch { call.reject("暂时无法完成请求，请稍后重试。", "source_unavailable") }
            }
        }
    }
    @objc func cancel(_ call: CAPPluginCall) {
        let id = call.getString("requestId") ?? ""
        DispatchQueue.main.async { self.tasks[id]?.cancel(); call.resolve() }
    }
    @objc func shareLoginQR(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            guard let image = self.lastQRCode, let controller = self.bridge?.viewController else { call.reject("请先生成登录二维码。", "input"); return }
            let share = UIActivityViewController(activityItems: [image], applicationActivities: nil)
            share.popoverPresentationController?.sourceView = controller.view
            share.popoverPresentationController?.sourceRect = CGRect(x: controller.view.bounds.midX, y: controller.view.bounds.midY, width: 1, height: 1)
            share.completionWithItemsHandler = { _, _, _, _ in call.resolve() }
            controller.present(share, animated: true)
        }
    }
    @objc func shareBackup(_ call: CAPPluginCall) {
        guard let text = call.getString("text"), let bytes = text.data(using: .utf8), bytes.count <= 64 * 1024 * 1024 else { call.reject("备份文件过大或无法读取。", "input"); return }
        DispatchQueue.global(qos: .userInitiated).async {
            let directory = FileManager.default.temporaryDirectory.appendingPathComponent("Barden-" + UUID().uuidString, isDirectory: true)
            let file = directory.appendingPathComponent("Barden.barden.json")
            do {
                try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
                try bytes.write(to: file, options: .atomic)
            } catch { try? FileManager.default.removeItem(at: directory); call.reject("无法生成备份文件，请检查剩余空间。", "storage"); return }
            DispatchQueue.main.async {
                guard let controller = self.bridge?.viewController, controller.presentedViewController == nil else { try? FileManager.default.removeItem(at: directory); call.reject("请先关闭当前系统窗口后重试。", "busy"); return }
                let share = UIActivityViewController(activityItems: [file], applicationActivities: nil)
                share.popoverPresentationController?.sourceView = controller.view
                share.popoverPresentationController?.sourceRect = CGRect(x: controller.view.bounds.midX, y: controller.view.bounds.midY, width: 1, height: 1)
                share.completionWithItemsHandler = { _, completed, _, error in
                    try? FileManager.default.removeItem(at: directory)
                    if error != nil { call.reject("备份未导出，请重试。", "share") } else { call.resolve(["completed": completed]) }
                }
                controller.present(share, animated: true)
            }
        }
    }

    private func useAccount(_ user: SourceJSON?, server: String) {
        let id = sourceString(user?["id"])
        let scope = id.isEmpty ? "" : SHA256.hash(data: Data((server+"|"+id).utf8)).map { String(format: "%02x", $0) }.joined()
        if scope != accountScope {
            for task in tasks.values { task.cancel() }; tasks.removeAll(); lastQRCode = nil
            accountScope = scope; books = BookSourceClient(scope: scope); music = MusicSourceClient(scope: scope)
        }
    }
    @objc func accountRequest(_ call: CAPPluginCall) {
        let path = call.getString("path") ?? "", data = call.getObject("data"), identity = call.getString("identity") ?? ""
        guard ["auth/configure", "auth/session", "auth/register", "auth/login", "auth/logout", "study", "study/save", "study/restore", "study/previous"].contains(path) else { call.reject("账号请求无效。", "input"); return }
        Task { @MainActor in
            do {
                var saved = SourceVault.read("barden-account")
                if path == "auth/configure" {
                    let raw = sourceString(data?["server"]).trimmingCharacters(in: .whitespacesAndNewlines)
                    guard let url = URL(string: raw), url.scheme == "https", url.host != nil, url.user == nil, url.password == nil, url.query == nil, url.fragment == nil, ["", "/"].contains(url.path), url.port == nil || url.port == 443 else { throw SourceFailure("请输入完整的 HTTPS 账号服务地址。", "input") }
                    let server = "https://" + url.host!
                    if sourceString(saved["server"]) != server { saved = ["server": server]; try SourceVault.write("barden-account", saved); self.useAccount(nil, server: server) }
                    call.resolve(["enabled": true, "server": server]); return
                }
                let server = sourceString(saved["server"])
                if server.isEmpty {
                    if path == "auth/session" { self.useAccount(nil, server: ""); call.resolve(["enabled": false, "server": ""]); return }
                    throw SourceFailure("请先填写账号服务地址。", "input")
                }
                let token = sourceString(saved["token"])
                var headers = ["Content-Type": "application/json", "X-Barden-Request": "1", "X-Barden-Native": "1", "X-Barden-Account": identity]
                if !token.isEmpty { headers["Authorization"] = "Bearer " + token }
                guard let url = URL(string: server+"/api/"+path) else { throw SourceFailure("账号服务地址无效。", "input") }
                let body = try data.map { try JSONSerialization.data(withJSONObject: $0) }
                let (bytes, response) = try await sourceRequest(url, method: data == nil ? "GET" : "POST", headers: headers, body: body, limit: 65*1024*1024, timeout: 30)
                var result = try sourceJSON(bytes)
                guard (200..<300).contains(response.statusCode) else { throw SourceFailure(sourceString(result["error"]), sourceString(result["code"])) }
                if let next = result.removeValue(forKey: "token") as? String { saved["token"] = next; saved["user"] = result["user"]; try SourceVault.write("barden-account", saved) }
                if ["auth/session", "auth/login", "auth/register"].contains(path) {
                    let user = result["user"] as? SourceJSON
                    if user == nil { saved.removeValue(forKey: "token"); saved.removeValue(forKey: "user"); try SourceVault.write("barden-account", saved) }
                    self.useAccount(user, server: server); result["server"] = server
                }
                if path == "auth/logout" { saved.removeValue(forKey: "token"); saved.removeValue(forKey: "user"); try SourceVault.write("barden-account", saved); self.useAccount(nil, server: server) }
                call.resolve(result)
            } catch let failure as SourceFailure { call.reject(failure.message, failure.code) }
            catch { call.reject("暂时无法连接账号服务，请稍后重试。", "account-unavailable") }
        }
    }
}
