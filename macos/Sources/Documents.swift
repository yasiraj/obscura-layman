import AppKit
import UniformTypeIdentifiers
import WebKit
import ImageIO

@MainActor
protocol PanelProvider {
    func open(in window: NSWindow, completion: @escaping (URL?) -> Void)
    func destination(in window: NSWindow, name: String, type: UTType, completion: @escaping (URL?) -> Void)
    func print(_ operation: NSPrintOperation, in window: NSWindow)
}

@MainActor
final class MacPanels: PanelProvider {
    func open(in window: NSWindow, completion: @escaping (URL?) -> Void) {
        let panel = NSOpenPanel()
        panel.title = "Open Workspace Backup"
        panel.message = "Choose an Obscura Layman JSON backup to review before restoring."
        panel.allowedContentTypes = [.json]
        panel.canChooseDirectories = false
        panel.allowsMultipleSelection = false
        panel.beginSheetModal(for: window) { response in
            completion(response == .OK ? panel.url : nil)
        }
    }

    func destination(in window: NSWindow, name: String, type: UTType, completion: @escaping (URL?) -> Void) {
        let panel = NSSavePanel()
        panel.title = "Save from Obscura Layman"
        panel.nameFieldStringValue = name
        panel.allowedContentTypes = [type]
        panel.isExtensionHidden = false
        panel.canCreateDirectories = true
        panel.beginSheetModal(for: window) { response in
            completion(response == .OK ? panel.url : nil)
        }
    }

    func print(_ operation: NSPrintOperation, in window: NSWindow) {
        operation.runModal(for: window, delegate: nil, didRun: nil, contextInfo: nil)
    }
}

enum ExportContent {
    case bytes(Data)
    case recording(URL)

    func write(to destination: URL) throws {
        let data: Data
        switch self {
        case .bytes(let bytes): data = bytes
        case .recording(let url): data = try Data(contentsOf: url, options: .mappedIfSafe)
        }
        try data.write(to: destination, options: .atomic)
    }
}

extension BreakwaterController {
    private static let movies: Set<String> = [
        "Asteria-Matched-Views.mp4", "Asteria-Range-04.mp4", "Helios-07-Satellite.mp4",
        "Skylark-04-Drone.mp4", "Skylark-04-External.mp4"
    ]

    // The page can offer a name and content, never a destination path.
    func exportDocument(_ body: [String: Any]) -> (String, UTType, ExportContent)? {
        guard let name = body["name"] as? String, !name.isEmpty, name.utf8.count <= 200,
              !(name.hasPrefix(".") || name.contains("/") || name.contains(":")),
              name.rangeOfCharacter(from: .controlCharacters) == nil else { return nil }
        let ext = (name as NSString).pathExtension.lowercased()
        switch body["action"] as? String {
        case "save":
            let types: [String: UTType] = ["md": UTType(filenameExtension: "md") ?? .plainText,
                                            "json": .json, "csv": .commaSeparatedText]
            guard let type = types[ext], let text = body["text"] as? String else { return nil }
            return (name, type, .bytes(Data(text.utf8)))
        case "frame":
            guard ext == "png", let png = body["png"] as? String,
                  let bytes = Data(base64Encoded: png), bytes.starts(with: [137,80,78,71,13,10,26,10]) else { return nil }
            return (name, .png, .bytes(bytes))
        case "strikePhoto":
            guard ext == "jpg", name.range(of: #"^Strike-[a-z]+-[0-9]{4}(-[0-9]{2}){5}\.jpg$"#, options: .regularExpression) != nil,
                  let jpg = body["jpeg"] as? String, jpg.utf8.count <= 24 * 1024 * 1024,
                  let bytes = Data(base64Encoded: jpg), bytes.starts(with: [255,216,255]),
                  let source = CGImageSourceCreateWithData(bytes as CFData, nil),
                  CGImageSourceGetType(source) as String? == UTType.jpeg.identifier,
                  CGImageSourceGetCount(source) == 1, CGImageSourceGetStatus(source) == .statusComplete
            else { return nil }
            return (name, .jpeg, .bytes(bytes))
        case "movie":
            guard Self.movies.contains(name) else { return nil }
            let url = root.appendingPathComponent("recordings").appendingPathComponent(name)
            return (name, .mpeg4Movie, .recording(url))
        default: return nil
        }
    }

    func userContentController(_ userContentController: WKUserContentController,
                               didReceive message: WKScriptMessage,
                               replyHandler: @escaping @MainActor @Sendable (Any?, String?) -> Void) {
        guard message.name == "breakwater", message.webView === web, message.frameInfo.isMainFrame,
              let body = message.body as? [String: Any], let action = body["action"] as? String else {
            replyHandler(false, nil)
            return
        }
        // The game's only export goes through a Save As sheet. Workspace commands stay on the workspace page.
        let photo = action == "strikePhoto"
        guard photo ? (gamePage(message.frameInfo.request.url) && gamePage(web.url)) :
                  workspacePage(message.frameInfo.request.url) else {
            replyHandler(false, nil)
            return
        }
        if action == "state" {
            replyHandler(handleState(body), nil)
            return
        }
        guard window.attachedSheet == nil else { replyHandler(false, nil); return }
        if action == "print", section == "briefing" {
            let info = NSPrintInfo.shared.copy() as! NSPrintInfo
            info.orientation = .portrait
            info.horizontalPagination = .fit
            info.verticalPagination = .automatic
            let operation = web.printOperation(with: info)
            operation.jobTitle = "Operation Breakwater — Briefing"
            panels.print(operation, in: window)
            replyHandler(true, nil)
            return
        }
        guard let (name, type, content) = exportDocument(body) else {
            replyHandler(false, nil)
            return
        }
        panels.destination(in: window, name: name, type: type) { [weak self] url in
            guard let self, let url else { replyHandler(false, nil); return }
            let bundle = Bundle.main.bundleURL.resolvingSymlinksInPath().path + "/"
            guard !url.resolvingSymlinksInPath().path.hasPrefix(bundle) else {
                self.warn("Choose a folder outside the application to keep your export.")
                replyHandler(false, nil)
                return
            }
            Task {
                do {
                    try await Task.detached(priority:.userInitiated) { try content.write(to: url) }.value
                    replyHandler(true, nil)
                } catch {
                    self.warn(error.localizedDescription)
                    replyHandler(false, nil)
                }
            }
        }
    }

    // The in-page file input and File > Open both use the same native picker.
    func webView(_ webView: WKWebView, runOpenPanelWith parameters: WKOpenPanelParameters,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping @MainActor @Sendable ([URL]?) -> Void) {
        guard frame.isMainFrame, workspacePage(frame.request.url),
              window.attachedSheet == nil else { completionHandler(nil); return }
        panels.open(in: window) { url in completionHandler(url.map { [$0] }) }
    }

    func openBackup() {
        panels.open(in: window) { [weak self] url in
            guard let self, let url else { return }
            do {
                let handle = try FileHandle(forReadingFrom: url)
                defer { try? handle.close() }
                let limit = 8 * 1024 * 1024
                let bytes = try handle.read(upToCount: limit + 1) ?? Data()
                guard bytes.count <= limit else {
                    self.warn("Choose a workspace backup no larger than 8 MB.")
                    return
                }
                guard let text = String(data: bytes, encoding: .utf8) else {
                    self.warn("That file could not be read as a JSON backup.")
                    return
                }
                self.dispatch("import", extra:["file":url.lastPathComponent, "contents": text])
            } catch { self.warn(error.localizedDescription) }
        }
    }

    func warn(_ message: String) {
        let alert = NSAlert()
        alert.messageText = "Obscura Layman"
        alert.informativeText = message
        alert.beginSheetModal(for: window)
    }
}
