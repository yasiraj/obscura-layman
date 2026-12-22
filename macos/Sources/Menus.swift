import AppKit
import WebKit

extension BreakwaterController: NSMenuItemValidation {
    func configureMenus() {
        let main = NSMenu()
        func menu(_ title: String) -> NSMenu {
            let root = main.addItem(withTitle: title, action: nil, keyEquivalent: "")
            let submenu = NSMenu(title: title)
            root.submenu = submenu
            return submenu
        }
        func action(_ menu: NSMenu, _ title: String, _ selector: Selector,
                    _ key: String = "", _ flags: NSEvent.ModifierFlags = [.command], target: AnyObject? = nil) {
            let item = menu.addItem(withTitle: title, action: selector, keyEquivalent: key)
            item.target = target
            item.keyEquivalentModifierMask = flags
        }
        func command(_ menu: NSMenu, _ title: String, _ name: String,
                     _ key: String = "", _ flags: NSEvent.ModifierFlags = [.command]) {
            let item = menu.addItem(withTitle: title, action: #selector(handleMenu(_:)), keyEquivalent: key)
            item.representedObject = name
            item.keyEquivalentModifierMask = flags
            item.target = self
        }

        let appMenu = menu(Self.appName)
        action(appMenu, "About " + Self.appName, #selector(NSApplication.orderFrontStandardAboutPanel(_:)), target: NSApp)
        appMenu.addItem(.separator())
        command(appMenu, "Settings…", "settings", ",")
        appMenu.addItem(.separator())
        let services = NSMenu(title: "Services")
        appMenu.addItem(withTitle: "Services", action: nil, keyEquivalent: "").submenu = services
        NSApp.servicesMenu = services
        appMenu.addItem(.separator())
        action(appMenu, "Hide " + Self.appName, #selector(NSApplication.hide(_:)), "h", target: NSApp)
        action(appMenu, "Hide Others", #selector(NSApplication.hideOtherApplications(_:)), "h", [.option,.command], target: NSApp)
        action(appMenu, "Show All", #selector(NSApplication.unhideAllApplications(_:)), target: NSApp)
        appMenu.addItem(.separator())
        action(appMenu, "Quit " + Self.appName, #selector(NSApplication.terminate(_:)), "q", target: NSApp)

        let file = menu("File")
        command(file, "New Note…", "note", "n")
        file.addItem(.separator())
        command(file, "Open Workspace Backup…", "open", "o")
        command(file, "Save Workspace Backup…", "save", "s")
        command(file, "Manage Backups…", "backup", "s", [.command, .shift])
        file.addItem(.separator())
        command(file, "Print Briefing…", "print", "p")
        file.addItem(.separator())
        action(file, "Close Window", #selector(NSWindow.performClose(_:)), "w")

        let edit = menu("Edit")
        action(edit, "Undo", Selector(("undo:")), "z")
        action(edit, "Redo", Selector(("redo:")), "z", [.command,.shift])
        edit.addItem(.separator())
        action(edit, "Cut", #selector(NSText.cut(_:)), "x")
        action(edit, "Copy", #selector(NSText.copy(_:)), "c")
        action(edit, "Paste", #selector(NSText.paste(_:)), "v")
        action(edit, "Select All", #selector(NSText.selectAll(_:)), "a")
        edit.addItem(.separator())
        command(edit, "Search Workspace…", "search", "k")

        let view = menu("View")
        for (index, item) in Self.sections.enumerated() {
            command(view, item.1, item.0, String(index + 1))
        }
        view.addItem(.separator())
        command(view, "Focus Mode", "focus", "f", [.command, .shift])
        action(view, "Enter Full Screen", #selector(NSWindow.toggleFullScreen(_:)), "f", [.control,.command])

        let go = menu("Go")
        command(go, "Back", "back", "[")
        command(go, "Forward", "forward", "]")

        let windows = menu("Window")
        NSApp.windowsMenu = windows
        action(windows, "Minimize", #selector(NSWindow.performMiniaturize(_:)), "m")
        action(windows, "Zoom", #selector(NSWindow.performZoom(_:)))
        windows.addItem(.separator())
        command(windows, "Show Workspace", "show")
        action(windows, "Bring All to Front", #selector(NSApplication.arrangeInFront(_:)), target: NSApp)

        let help = menu("Help")
        NSApp.helpMenu = help
        command(help, "Keyboard Shortcuts", "help", "/")
        command(help, "Exercise Information", "about")
        help.addItem(.separator())
        command(help, "Quick Start", "guide")
        command(help, "Data and Software Credits", "credits")
        NSApp.mainMenu = main
    }

    func validateMenuItem(_ item: NSMenuItem) -> Bool {
        guard let name = item.representedObject as? String else { return true }
        item.state = (name == section || (name == "focus" && focused && !section.isEmpty)) ? .on : .off
        if name == "show" || name == "credits" || name == "guide" { return true }
        if dialogOpen || window.attachedSheet != nil { return false }
        // History is the way out of the game, where every other command is off.
        if !section.isEmpty || gamePage(web.url) {
            if name == "back" { return web.canGoBack }
            if name == "forward" { return web.canGoForward }
        }
        if section.isEmpty { return false }
        return section != "range" || !["open","backup","save","print","note"].contains(name)
    }

    @objc func handleMenu(_ item: NSMenuItem) {
        guard let name = item.representedObject as? String, validateMenuItem(item) else { return }
        if !window.isVisible || window.isMiniaturized { showWindow() }
        switch name {
        case "open": openBackup()
        case "show": showWindow()
        case "back": web.goBack()
        case "forward": web.goForward()
        case "credits", "guide":
            let url = root.appendingPathComponent(name == "guide" ? "START-HERE.txt" : "NOTICES.txt")
            NSWorkspace.shared.open(url)
        default: dispatch(name)
        }
    }

    func dispatch(_ name: String, extra: [String:String] = [:]) {
        guard workspacePage(web.url), window.attachedSheet == nil else { return }
        var command = extra
        command["name"] = name
        web.callAsyncJavaScript(
            "window.dispatchEvent(new CustomEvent('breakwater-command', {detail: payload}))",
            arguments: ["payload": command], in: nil, in: .page
        ) { [weak self] result in
            if case .failure(let error) = result { self?.warn(error.localizedDescription) }
        }
    }
}
