import AppKit

@main
struct BreakwaterMain {
    @MainActor static func main() {
        let app = NSApplication.shared
        let controller = BreakwaterController()
        app.setActivationPolicy(.regular)
        app.delegate = controller
        withExtendedLifetime(controller) { app.run() }
    }
}
