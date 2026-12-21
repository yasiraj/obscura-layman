import AppKit
import UniformTypeIdentifiers
import WebKit

struct CheckFailure: Error, CustomStringConvertible {
    let description: String
    init(_ reason: String) { description = reason }
}

@MainActor final class TestPanels: PanelProvider {
    let folder: URL
    var opening: URL?
    var offered: [String] = []
    var cancelled = false
    var printJob = ""
    init(_ folder: URL) { self.folder = folder }
    func open(in window: NSWindow, completion: @escaping (URL?) -> Void) {
        completion(opening)
    }
    func destination(in window: NSWindow, name: String, type: UTType, completion: @escaping (URL?) -> Void) {
        offered.append(name)
        completion(cancelled ? nil : folder.appendingPathComponent(name))
    }
    func print(_ operation: NSPrintOperation, in window: NSWindow) {
        printJob = operation.jobTitle ?? ""
    }
}

@MainActor final class Session {
    let native: BreakwaterController
    let panels: TestPanels
    var web: WKWebView { native.web }
    init(root: URL, directory: URL, id: UUID, prefs: UserDefaults) {
        panels = TestPanels(directory)
        native = BreakwaterController(root: root, defaults: prefs, store: WKWebsiteDataStore(forIdentifier: id), panels: panels)
    }

    func js(_ code: String) async throws -> Any? {
        try await web.evaluateJavaScript(code)
    }

    func check(_ ok: Bool, _ problem: String) throws {
        if !ok { throw CheckFailure(problem) }
    }

    func until(_ title: String, _ passes: () async throws -> Bool) async throws {
        let timeout = Date().addingTimeInterval(16)
        while Date() < timeout {
            if try await passes() { return }
            try await Task.sleep(for: .milliseconds(65))
        }
        let info = try? await js("JSON.stringify([location.href, document.title,document.body.innerText.slice(0, 230)])")
        throw CheckFailure("Timed out: " + title + " | " + native.section + " | " + String(describing:info))
    }

    func waitJS(_ expression: String) async throws {
        try await until(expression) { try await self.js("!!(" + expression + ")") as? Bool == true }
    }

    func click(_ selector: String) async throws {
        try await waitJS("document.querySelector('" + selector + "')")
        _ = try await js("document.querySelector('" + selector + "').click()")
    }

    func item(_ name: String) throws -> NSMenuItem {
        guard let option = NSApp.mainMenu?.items.flatMap({ $0.submenu?.items ?? [] })
            .first(where: { $0.representedObject as? String == name }) else { throw CheckFailure("Missing menu item " + name) }
        return option
    }

    func menu(_ name: String) throws {
        let option = try item(name)
        try check(native.validateMenuItem(option), "Disabled menu item " + name)
        try check(NSApp.sendAction(option.action!, to: option.target, from: option), "AppKit rejected " + name)
    }

    func waitFile(_ suffix: String) async throws -> URL {
        try await until("export " + suffix) {
            if self.native.window.attachedSheet != nil { throw CheckFailure("Sheet interrupted export. Offered = " + String(describing:self.panels.offered)) }
            return self.panels.offered.contains { name in
                name.hasSuffix(suffix) && FileManager.default.fileExists(atPath: self.panels.folder.appendingPathComponent(name).path)
            }
        }
        return panels.folder.appendingPathComponent(panels.offered.first { $0.hasSuffix(suffix) }!)
    }

    func switchTo(_ name: String) async throws {
        try menu(name)
        try await until(name) { self.native.section == name }
    }

    func start() async throws {
        native.configureWindow()
        native.configureMenus()
        native.window.alphaValue = 0.001
        native.window.orderBack(nil)
        native.loadApp()
        try await until("state message from local page") { !self.native.section.isEmpty }
        try check(native.localPage(web.url), "Page escaped the app")
        try check(!native.validRoute("imagery/../bad"), "Invalid route accepted")
        try check(!native.localPage(URL(string:"https://example.org/index.html")), "Remote page accepted")
        try check(native.exportDocument(["action":"movie","name":"../index.html"]) == nil, "Invalid movie name accepted")
        try check(native.exportDocument(["action":"save","name":"../../note.json","text":""]) == nil, "Invalid export name accepted")
        try check(native.exportDocument(["action":"save","name":"file.app","text":""]) == nil, "Wrong export type accepted")
        print("Launched", native.window.title, "from the bundle with native messaging")
    }

    func smoke() async throws {
        try check(native.section == "map","Unexpected startup route")
        try await waitJS("document.querySelector('svg.scene')")
        for (i, section) in BreakwaterController.sections.enumerated() {
            let command = try item(section.0)
            try check(command.keyEquivalent == String(i+1) && command.keyEquivalentModifierMask.contains(.command), "Missing command key")
        }
        try menu("search")
        try await until("search") { self.native.dialogOpen }
        try check(!native.validateMenuItem(item("graph")), "Keyboard command can replace a dialog")
        try await click("dialog [aria-label=\"Close dialog\"]")
        try await until("search closed") { !self.native.dialogOpen }
        try menu("note")
        try await waitJS("document.querySelector('dialog textarea')")
        _ = try await js("""
          const field = document.querySelector('dialog textarea')
          Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(field,'Isolated native workspace check')
          field.dispatchEvent(new Event('input',{bubbles:true}))
          """)
        try await click("dialog button[type=submit]")
        try await until("saved note") { !self.native.dialogOpen }
        try await waitJS("localStorage.getItem('asteria.v1.notes')?.includes('Isolated native workspace check')")
        try menu("save")
        let file = try await waitFile(".json")
        var doc = try JSONSerialization.jsonObject(with: Data(contentsOf: file)) as! [String:Any]
        try check(doc["format"] as? String == "asteria.breakwater", "Backup not readable")
        doc["time"] = 500.25
        doc["selectedId"] = "PRT-002"
        let replacement = panels.folder.appendingPathComponent("Edited form 'with quotes'.json")
        try JSONSerialization.data(withJSONObject: doc).write(to: replacement)
        panels.opening = replacement
        try menu("open")
        try await waitJS("document.querySelector('dialog')?.innerText.includes('After restore')")
        try await click("dialog .dialog-footer .primary")
        try await until("restored") { !self.native.dialogOpen && self.web.url?.fragment == "map/PRT-002" }
        try await waitJS("document.querySelector('.transport-clock strong').innerText === '08:08:20'")
        print("Native menus, modal lock, note, UTF-8 backup, preview and restore passed")
        try await switchTo("graph")
        try menu("back")
        try await until("back") { self.native.section == "map" }
        try menu("forward")
        try await until("forward") { self.native.section == "graph" }
        try await switchTo("timeline")
        try await switchTo("objects")
        try await click("[aria-label=\"Export CSV\"]")
        let csv = try await waitFile(".csv")
        try check(try String(contentsOf: csv, encoding: .utf8).contains("MV Meridian"),"Incorrect CSV")
        try menu("print")
        try await until("native print operation") { self.panels.printJob.contains("Briefing") }
        print("Navigation history, CSV export, and print operation passed")
        try await switchTo("map")
        _ = try await js("document.querySelector('button[aria-label=\"Operation views\"]').click()")
        _ = try await js("Array.from(document.querySelectorAll('button')).find(b=>b.textContent.includes('Strait overview')).click()")
        try await until("main vessel") { self.web.url?.fragment == "map/VES-001" }
        try await switchTo("imagery")
        try await waitJS("document.querySelector('.im-scene')?.dataset.seconds && document.querySelectorAll('.im-angle-stack canvas').length===2")
        try await click("[aria-label=\"Save frame (C)\"]")
        let photo = try await waitFile(".png")
        try check(NSImage(contentsOf: photo) != nil,"Image corrupt")
        try await click(".im-recordings")
        try await waitJS("document.querySelector('video')?.readyState >= 2")
        try await click("dialog a[download]")
        let mp4 = try await waitFile(".mp4")
        let source = native.root.appendingPathComponent("recordings").appendingPathComponent(mp4.lastPathComponent)
        try check(FileManager.default.contentsEqual(atPath:source.path,andPath:mp4.path), "Movie export corrupted")
        try await click("[aria-label=\"Close recordings\"]")
        try await until("recordings closed") { !self.native.dialogOpen }
        print("WebGL, PNG and byte-identical MP4 export passed")
        try await switchTo("briefing")
        try await waitJS("document.querySelector('.briefing')?.innerText.includes('Isolated native workspace check')")
        try await Task.sleep(for: .milliseconds(550))
    }
}

@main struct Runner {
    @MainActor static func main() {
        let args = CommandLine.arguments
        let root = URL(fileURLWithPath: args[1]).standardizedFileURL.deletingLastPathComponent()
        let folder = URL(fileURLWithPath: args[2])
        let id = UUID(uuidString:args[3])!
        let suite = "local.asteria.tests." + id.uuidString
        let prefs = UserDefaults(suiteName:suite)!
        let app = NSApplication.shared
        app.setActivationPolicy(.accessory)
        DispatchQueue.global().asyncAfter(deadline:.now() + 95) { exit(4) }
        Task { @MainActor in
            do {
                if args[4] == "clean" {
                    prefs.removePersistentDomain(forName: suite)
                    // WebKit must be initialized before its static data store calls.
                    _ = WKWebsiteDataStore.default()
                    let identifiers = await WKWebsiteDataStore.allDataStoreIdentifiers
                    if identifiers.contains(id) { try await WKWebsiteDataStore.remove(forIdentifier: id) }
                    exit(0)
                }
                let run = Session(root:root,directory:folder,id:id,prefs:prefs)
                try await run.start()
                if args[4] == "first" { try await run.smoke() }
                else {
                    try run.check(run.native.section == "briefing","Workspace did not survive a restart")
                    try await run.waitJS("document.querySelector('.briefing')?.innerText.includes('Isolated native workspace check')")
                    print("Independent second process reopened the briefing with its saved note")
                }
                run.native.window.close()
                run.native.applicationWillTerminate(Notification(name:NSApplication.willTerminateNotification))
                exit(0)
            } catch {
                print("FAILED", error)
                exit(1)
            }
        }
        app.run()
    }
}
