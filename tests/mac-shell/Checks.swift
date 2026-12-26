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

// Stands in for the key window, so the check can hold the pointer without taking the user's focus.
final class KeyWindow: WorkspaceWindow {
    override var isKeyWindow: Bool { true }
}

final class Passed: @unchecked Sendable { var count = 0 }
final class BeepResponder: NSResponder {
    static let name = Notification.Name("EscapePassed")
    @MainActor static let shared = BeepResponder()
    override func keyDown(with event: NSEvent) {
        if event.keyCode == 53 { NotificationCenter.default.post(name: Self.name, object: nil) }
    }
    override func cancelOperation(_ sender: Any?) { NotificationCenter.default.post(name: Self.name, object: nil) }
}

extension Session {
    func enterGame() async throws {
        _ = try await js("document.querySelector('button[aria-label=\"Obscura Layman menu\"]').click()")
        try await waitJS("Array.from(document.querySelectorAll('button')).some(b=>b.textContent.trim()==='Strike, the game')")
        _ = try await js("Array.from(document.querySelectorAll('button')).find(b=>b.textContent.trim()==='Strike, the game').click()")
        try await until("game page") { self.native.gamePage(self.web.url) && !self.web.isLoading }
        try await waitJS("document.querySelector('#strike a[href=\"./index.html\"]')")
    }

    func megabytes(_ key: String) -> Int {
        guard web.responds(to: Selector((key))), let pid = web.value(forKey: key) as? Int32, pid > 0 else { return -1 }
        var usage = rusage_info_v4()
        let failed = withUnsafeMutablePointer(to: &usage) {
            $0.withMemoryRebound(to: rusage_info_t?.self, capacity: 1) { proc_pid_rusage(pid, RUSAGE_INFO_V4, $0) }
        }
        return failed == 0 ? Int(usage.ri_phys_footprint / 1_048_576) : -1
    }
    func memory(_ when: String) {
        print("Memory", when, "page", megabytes("_webProcessIdentifier"), "MB, GPU", megabytes("_gpuProcessIdentifier"), "MB")
    }

    func game() async throws {
        let commands = NSApp.mainMenu!.items.flatMap { $0.submenu?.items ?? [] }.filter { $0.representedObject is String }
        let always: Set<String> = ["show", "credits", "guide"]
        try await switchTo("graph")
        memory("in the workspace")
        try await enterGame()
        memory("at the game menu")
        try check(native.window.title.hasSuffix("Strike"), "Wrong title " + native.window.title)
        for option in commands {
            let name = option.representedObject as! String
            if always.contains(name) { continue }
            try check(native.validateMenuItem(option) == (name == "back"), "Menu state in the game: " + name)
            if name != "back" { native.handleMenu(option) }
            try check(option.state == .off, "Checked in the game: " + name)
        }
        native.dispatch("note")
        let reply = try await web.callAsyncJavaScript("""
          const send = (body) => webkit.messageHandlers.breakwater.postMessage(body)
          return [await send({action:'state',view:'briefing',id:'none'}), await send({action:'save',name:'x.json',text:'{}'}), await send({action:'print'})]
          """, in: nil, contentWorld: .page) as? [Bool]
        try check(reply == [false, false, false], "The game reached the native bridge")
        try check(native.section.isEmpty && panels.offered.isEmpty && panels.printJob.isEmpty && native.window.attachedSheet == nil,
                  "A workspace command acted on the game")
        let photo = try await web.callAsyncJavaScript("""
          const send = (body) => webkit.messageHandlers.breakwater.postMessage(body)
          const canvas = document.createElement("canvas")
          const jpeg = canvas.toDataURL("image/jpeg").split(",")[1]
          const name = "Strike-caldera-2026-12-26-12-00-00.jpg"
          const action = "strikePhoto"
          return [await send({action,name,jpeg:"/9j/"}),await send({action,name:"../"+name,jpeg}),
            await send({action:'frame',name:'frame.png',png:canvas.toDataURL().split(",")[1]}),
            await send({action,name,jpeg})]
          """, in: nil, contentWorld: .page) as? [Bool]
        try check(photo == [false,false,false,true], "Only a game photograph may reach the Save As sheet")
        let file = try await waitFile(".jpg")
        let image = NSImage(contentsOf: file)
        try check(image?.size.width == 300 && panels.offered.count == 1, "Invalid game photograph")
        panels.offered.removeAll()
        for address in ["./START-HERE.txt", "./NOTICES.txt", "./recordings/Asteria-Range-04.mp4", "../Info.plist", "./",
                        "https://example.org/", "http://127.0.0.1:9/strike.html", "data:text/html,x", "about:blank"] {
            _ = try await web.callAsyncJavaScript("location.href = address", arguments: ["address": address], in: nil, contentWorld: .page)
            try await Task.sleep(for: .milliseconds(180))
            try check(native.window.attachedSheet == nil, "An alert opened for " + address)
            try check(native.gamePage(web.url), "Left the game for " + address + ", now at " + String(describing: web.url))
        }
        _ = try await js("window.open('./index.html'); const f = document.createElement('iframe'); f.src = './index.html'; document.body.append(f); true")
        try await Task.sleep(for: .milliseconds(300))
        try check(try await js("(()=>{const f=document.querySelector('iframe');const n=f.contentDocument?.body?.childElementCount??0;f.remove();return n})()") as? Int == 0, "A frame opened a page")
        print("Game page, idle workspace menus, closed bridge and refused addresses passed")

        _ = try await js("document.querySelector('#strike a[href=\"./index.html\"]').click()")
        try await until("way back") { !self.native.section.isEmpty && self.native.workspacePage(self.web.url) }
        try await switchTo("objects")
        try await enterGame()
        try menu("back")
        try await until("Go, Back from the game") { self.native.section == "objects" }
        try await switchTo("timeline")
        try menu("back")
        try await until("history after the game") { self.native.section == "objects" }
        print("Link back, Go > Back and the menus afterwards passed")

        // WebKit fails a file outside the bundle instead of asking, so the app offers to reopen the workspace.
        try await enterGame()
        _ = try await js("location.href = 'file:///etc/hosts'; true")
        try await until("refused outside file") { self.native.window.attachedSheet != nil }
        try check(native.gamePage(web.url), "Opened a file outside the app")
        native.window.endSheet(native.window.attachedSheet!, returnCode: .alertFirstButtonReturn)
        try await until("workspace after the refusal") { self.native.section == "objects" }
        print("A file outside the app was refused")
    }

    func pointer() async throws {
        _ = try await js("""
          window.pointer = []
          for (const kind of ['pointerlockchange','pointerlockerror']) document.addEventListener(kind, () => pointer.push(kind + (document.pointerLockElement ? ' held' : '')))
          window.addEventListener('blur', () => pointer.push('blur'))
          document.querySelector('canvas').requestPointerLock()
          true
          """)
        try await waitJS("pointer.length")
    }

    // Escape pauses and resumes the game, and never reaches the part of AppKit that leaves full screen.
    func escape() async throws {
        let window = native.window!
        // Stands in for NSWindow's own handling: it only runs when a key gets past the app's window class.
        let passed = Passed()
        let watch = NotificationCenter.default.addObserver(forName: BeepResponder.name, object: nil, queue: nil) { _ in passed.count += 1 }
        defer { NotificationCenter.default.removeObserver(watch) }
        window.nextResponder = BeepResponder.shared
        func press() {
            for type in [NSEvent.EventType.keyDown, .keyUp] {
                window.sendEvent(NSEvent.keyEvent(with: type, location: .zero, modifierFlags: [], timestamp: ProcessInfo.processInfo.systemUptime,
                                                  windowNumber: window.windowNumber, context: nil, characters: "\u{1b}",
                                                  charactersIgnoringModifiers: "\u{1b}", isARepeat: false, keyCode: 53)!)
            }
        }
        let paused = "Array.from(document.querySelectorAll('.strike-hud *')).some(e=>/^(Resume|Continue)/.test(e.textContent.trim())&&e.matches('button')&&e.offsetParent)"
        press()
        try await waitJS(paused)
        try await Task.sleep(for: .milliseconds(500))
        try check(try await js(paused) as? Bool == true, "One press paused and resumed")
        press()
        try await waitJS("!(" + paused + ")")
        press()
        try await waitJS(paused)
        try check(passed.count == 0, "Escape passed the game window \(passed.count) times")
        try check(!window.isMiniaturized && window.isVisible, "Escape hid the window")
        print("Escape paused, resumed and paused again, and stayed inside the game")
    }

    func flight() async throws {
        // The workspace has no use for the pointer, and the app says so.
        try await switchTo("imagery")
        try await waitJS("document.querySelector('canvas')")
        try await pointer()
        try check(try await js("pointer.join()") as? String == "pointerlockerror", "The workspace held the pointer")
        try await enterGame()
        object_setClass(native.window, KeyWindow.self)
        native.window.makeFirstResponder(web)
        NotificationCenter.default.post(name: NSWindow.didBecomeKeyNotification, object: native.window)
        // Start the mission for real: assets, shaders and a few seconds of flight.
        _ = try await js("Array.from(document.querySelectorAll('button')).find(b=>/^Launch mission/.test(b.textContent.trim())).click()")
        let began = Date()
        while try await js("document.querySelector('.strike-hud').dataset.screen") as? String != "drone" {
            try check(Date().timeIntervalSince(began) < 45, "The mission did not load")
            try check(native.gamePage(web.url), "The page was lost while loading")
            try await Task.sleep(for: .milliseconds(200))
        }
        print("Mission loaded in", String(format: "%.1f s", Date().timeIntervalSince(began)))
        // At its menu the game lets go of the pointer, so ask again in flight, as a click does.
        // The first frames can outlast a request's moment, so try as often as a player would click.
        for _ in 0..<5 where try await js("!!document.pointerLockElement") as? Bool != true { try await pointer() }
        try await Task.sleep(for: .seconds(4))
        let events = try await js("(window.pointer ?? []).join()") as? String ?? ""
        try check(try await js("document.pointerLockElement === document.querySelector('canvas')") as? Bool == true,
                  "The game could not hold the pointer: " + events + (NSApp.isActive ? "" : ", app not active"))
        print("Pointer refused to the workspace, held for four seconds of flight")
        memory("in flight")
        try check(native.gamePage(web.url), "The page was lost in flight")
        try await escape()
        try menu("back")
        try await until("back from the flight") { !self.native.section.isEmpty }
        try await Task.sleep(for: .seconds(3))
        memory("back in the workspace")
    }
}

@main struct Runner {
    @MainActor static func main() {
        let args = CommandLine.arguments
        // Relative to its parent, like the address the real app bundle hands out.
        let web = URL(fileURLWithPath: args[1]).standardizedFileURL.deletingLastPathComponent()
        let root = URL(fileURLWithPath: web.lastPathComponent, isDirectory: true,
                       relativeTo: web.deletingLastPathComponent())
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
                else if args[4] == "game" { try await run.game() }
                else if args[4] == "flight" { try await run.flight() }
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
