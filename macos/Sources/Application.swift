import AppKit
import WebKit

/// macOS leaves full screen on Escape. In the game Escape means pause, so there it stops at the window.
class WorkspaceWindow: NSWindow {
    var keepsEscape: () -> Bool = { false }
    static func isEscape(_ event: NSEvent) -> Bool { event.type == .keyDown && event.keyCode == 53 }

    override func performKeyEquivalent(with event: NSEvent) -> Bool {
        // The page still gets the key: the web view asks for it before the window's own shortcuts.
        if Self.isEscape(event), keepsEscape() { return contentView?.performKeyEquivalent(with: event) ?? false }
        return super.performKeyEquivalent(with: event)
    }
    override func keyDown(with event: NSEvent) {
        if Self.isEscape(event), keepsEscape() { return }
        super.keyDown(with: event)
    }
    override func cancelOperation(_ sender: Any?) {
        if !keepsEscape() { super.cancelOperation(sender) }
    }
}

@MainActor
final class BreakwaterController: NSObject, NSApplicationDelegate, NSWindowDelegate,
    WKNavigationDelegate, WKUIDelegate, WKScriptMessageHandlerWithReply {
    static let appName = "Obscura Layman"
    static let sections = [
        ("map", "Map"), ("imagery", "Imagery"), ("range", "Range"),
        ("graph", "Graph"), ("objects", "Objects"), ("timeline", "Timeline"),
        ("briefing", "Briefing")
    ]
    static let sources: Set<String> = [
        "https://registry.opendata.aws/sentinel-2-l2a-cogs/",
        "https://registry.opendata.aws/terrain-tiles/"
    ]
    let root: URL
    var entry: URL { root.appendingPathComponent("index.html") }
    var game: URL { root.appendingPathComponent("strike.html") }
    let defaults: UserDefaults
    let store: WKWebsiteDataStore
    let panels: PanelProvider
    private(set) var window: WorkspaceWindow!
    private(set) var web: WKWebView!
    private(set) var section = ""
    private(set) var dialogOpen = false
    private(set) var focused = false
    private var lastFailure = Date.distantPast
    private var readiness: DispatchWorkItem?

    init(root: URL = Bundle.main.resourceURL!.appendingPathComponent("Web"),
         defaults: UserDefaults = .standard,
         store: WKWebsiteDataStore? = nil,
         panels: PanelProvider? = nil) {
        // The bundle hands out a relative address, which loses its start when a route is added to it.
        self.root = root.absoluteURL
        self.defaults = defaults
        self.store = store ?? .default()
        self.panels = panels ?? MacPanels()
        super.init()
    }

    func applicationDidFinishLaunching(_ notification: Notification) {
        NSApp.appearance = NSAppearance(named: .darkAqua)
        NSWindow.allowsAutomaticWindowTabbing = false
        configureWindow()
        configureMenus()
        loadApp()
        showWindow()
        NSApp.activate(ignoringOtherApps: true)
    }

    func configureWindow() {
        let config = WKWebViewConfiguration()
        config.websiteDataStore = store
        config.mediaTypesRequiringUserActionForPlayback = []
        config.preferences.javaScriptCanOpenWindowsAutomatically = false
        // Otherwise WebKit keeps a page after you leave it, and the game holds over 1 GB.
        if config.preferences.responds(to: NSSelectorFromString("_setUsesPageCache:")) {
            config.preferences.setValue(false, forKey: "usesPageCache")
        }
        config.userContentController.addScriptMessageHandler(self, contentWorld: .page, name: "breakwater")
        let visible = NSScreen.main?.visibleFrame ?? NSRect(x: 0, y: 0, width: 1440, height: 900)
        let size = NSSize(width: min(1720, max(1024, visible.width - 54)),
                          height: min(1120, max(620, visible.height - 76)))
        let frame = NSRect(origin: .zero, size: size)
        window = WorkspaceWindow(contentRect: frame, styleMask: [.titled, .closable, .miniaturizable, .resizable],
                                 backing: .buffered, defer: false)
        window.keepsEscape = { [weak self] in self?.gamePage(self?.web?.url) ?? false }
        window.title = Self.appName
        window.titlebarAppearsTransparent = true
        window.titlebarSeparatorStyle = .none
        window.contentMinSize = NSSize(width: 1024, height: min(640, size.height))
        window.isReleasedWhenClosed = false
        window.collectionBehavior = [.fullScreenPrimary]
        window.delegate = self
        window.backgroundColor = NSColor(srgbRed: 0.072, green: 0.094, blue: 0.122, alpha: 1)
        window.center()
        if defaults === UserDefaults.standard {
            window.setFrameAutosaveName("BreakwaterMain")
        }
        web = WKWebView(frame: frame, configuration: config)
        web.navigationDelegate = self
        web.uiDelegate = self
        web.underPageBackgroundColor = window.backgroundColor
        web.allowsBackForwardNavigationGestures = false
        web.autoresizingMask = [.width, .height]
        window.contentView = web
        window.initialFirstResponder = web
    }

    func showWindow() {
        if window.isMiniaturized { window.deminiaturize(nil) }
        window.makeKeyAndOrderFront(nil)
        if window.firstResponder === window { window.makeFirstResponder(web) }
    }

    func applicationShouldHandleReopen(_ sender: NSApplication, hasVisibleWindows flag: Bool) -> Bool {
        showWindow()
        return false
    }

    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool { false }

    func applicationWillTerminate(_ notification: Notification) {
        readiness?.cancel()
        web?.configuration.userContentController.removeScriptMessageHandler(forName: "breakwater", contentWorld: .page)
    }

    // Only navigate between the workspace and the game. Local charts and MP4s
    // are read-only resources. Only the two attribution links leave the app.
    func localPage(_ url: URL?) -> Bool {
        guard let url, url.isFileURL else { return false }
        return workspacePage(url) || gamePage(url)
    }

    // Only the workspace may use the native bridge and the workspace menus.
    func workspacePage(_ url: URL?) -> Bool { same(url, entry) }
    func gamePage(_ url: URL?) -> Bool { same(url, game) }
    private func same(_ url: URL?, _ page: URL) -> Bool {
        guard let url, url.isFileURL else { return false }
        return url.standardizedFileURL.path == page.standardizedFileURL.path
    }

    // WebKit asks its host before a page may hold the pointer. Only the game uses it.
    @objc(_webViewDidRequestPointerLock:completionHandler:)
    func webViewDidRequestPointerLock(_ webView: WKWebView, completionHandler: @escaping @MainActor (Bool) -> Void) {
        completionHandler(gamePage(webView.url))
    }

    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
                 decisionHandler: @escaping @MainActor @Sendable (WKNavigationActionPolicy) -> Void) {
        let url = action.request.url
        if localPage(url), action.targetFrame?.isMainFrame == true {
            decisionHandler(.allow)
            return
        }
        if action.navigationType == .linkActivated, let url, Self.sources.contains(url.absoluteString) {
            NSWorkspace.shared.open(url)
        }
        decisionHandler(.cancel)
    }

    // The game sends no state, so the last workspace must not keep its menus enabled.
    func webView(_ webView: WKWebView, didCommit navigation: WKNavigation!) {
        guard gamePage(webView.url) else { return }
        readiness?.cancel()
        section = ""
        dialogOpen = false
        window.title = Self.appName + " — Strike"
    }

    // If WebKit does keep the workspace, going back restores it with nothing new to report.
    // It reports its state whenever a dialog comes or goes, so this asks for that report.
    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        guard section.isEmpty, workspacePage(webView.url) else { return }
        webView.evaluateJavaScript("document.body.append(document.createElement('dialog')); document.body.lastChild.remove()")
    }

    func loadApp() {
        readiness?.cancel()
        guard FileManager.default.isReadableFile(atPath: entry.path) else {
            recover("The application is missing its workspace. Reinstall the complete app bundle.")
            return
        }
        section = ""
        var url = entry
        if let route = defaults.string(forKey: "LastWorkspace"), validRoute(route) {
            var components = URLComponents(url: entry, resolvingAgainstBaseURL: true)
            components?.fragment = route
            url = components?.url ?? entry
        }
        web.loadFileURL(url, allowingReadAccessTo: root)
        let timer = DispatchWorkItem { [weak self] in
            guard let self, self.section.isEmpty else { return }
            self.recover("WebKit did not finish opening the workspace.")
        }
        readiness = timer
        DispatchQueue.main.asyncAfter(deadline: .now() + 30, execute: timer)
    }

    func validRoute(_ route: String) -> Bool {
        let parts = route.components(separatedBy: "/")
        return parts.count == 2 && Self.sections.contains { $0.0 == parts[0] } &&
            parts[1].range(of: "^(none|[A-Z]{3}-[0-9]{3})$", options: .regularExpression) != nil
    }

    func handleState(_ body: [String: Any]) -> Bool {
        guard let view = body["view"] as? String, let id = body["id"] as? String,
              let title = Self.sections.first(where: { $0.0 == view })?.1,
              validRoute(view + "/" + id) else { return false }
        readiness?.cancel()
        section = view
        dialogOpen = body["modal"] as? Bool ?? false
        focused = body["focus"] as? Bool ?? false
        defaults.set(view + "/" + id, forKey: "LastWorkspace")
        window.title = Self.appName + " — " + title
        return true
    }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        if Date().timeIntervalSince(lastFailure) < 60 {
            recover("WebKit closed unexpectedly more than once.")
        } else {
            lastFailure = Date()
            loadApp()
        }
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        navigationFailed(error)
    }
    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
        navigationFailed(error)
    }
    private func navigationFailed(_ error: Error) {
        if (error as NSError).code != NSURLErrorCancelled { recover(error.localizedDescription) }
    }
    private func recover(_ explanation: String) {
        readiness?.cancel()
        guard window.attachedSheet == nil else { return }
        let alert = NSAlert()
        alert.messageText = "Could not open Obscura Layman"
        alert.informativeText = explanation
        alert.addButton(withTitle: "Try Again")
        alert.addButton(withTitle: "Quit")
        alert.beginSheetModal(for: window) { [weak self] response in
            if response == .alertFirstButtonReturn { self?.loadApp() }
            else { NSApp.terminate(nil) }
        }
    }
}
