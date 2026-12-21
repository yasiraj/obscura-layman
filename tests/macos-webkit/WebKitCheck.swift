// Offline WKWebView compatibility check for the built app.
// Usage: tests/macos-webkit/run.sh [path/to/index.html]
// Uses public API only, an in-memory data store, and never activates or takes focus.
import AppKit
import AVFoundation
import Network
import VideoToolbox
import WebKit

struct Failure: Error, CustomStringConvertible {
  let description: String
  init(_ text: String) { description = text }
}
func expect(_ ok: Bool, _ text: @autoclosure () -> String) throws {
  if !ok { throw Failure(text()) }
}
func log(_ text: String) {
  print(text)
  fflush(stdout)
}
typealias Object = [String: Any]

/// Every web request is sent to this loopback proxy, which records the
/// destination and hangs up. Nothing it sees can leave the machine.
final class Sink: @unchecked Sendable {
  private let listener: NWListener
  private let queue = DispatchQueue(label: "sink")
  private var seen: [String] = []
  init() throws {
    let options = NWParameters.tcp
    options.requiredLocalEndpoint = .hostPort(host: "127.0.0.1", port: .any)
    listener = try NWListener(using: options)
  }
  func start() async throws -> NWEndpoint.Port {
    listener.newConnectionHandler = { [weak self] link in
      guard let self else { return }
      link.start(queue: self.queue)
      link.receive(minimumIncompleteLength: 1, maximumLength: 4096) { data, _, _, _ in
        let text = String(decoding: data ?? Data(), as: UTF8.self)
        self.seen.append(text.components(separatedBy: "\r\n").first ?? "unreadable request")
        link.cancel()
      }
    }
    listener.start(queue: queue)
    for _ in 0..<100 {
      if case .ready = listener.state, let port = listener.port { return port }
      try await Task.sleep(for: .milliseconds(20))
    }
    throw Failure("the loopback proxy did not start")
  }
  var requests: [String] { queue.sync { seen } }
  func stop() { listener.cancel() }
}

// Runs in the page's own world before any app code.
let pageHooks = """
(() => {
  const send = (kind, text) => webkit.messageHandlers.qa.postMessage({ kind, text: String(text).slice(0, 400) })
  addEventListener('error', (e) => {
    if (e.target && e.target !== window) send('error', 'resource: ' + e.target.tagName + ' ' + String(e.target.currentSrc || e.target.src || e.target.href).slice(0, 200))
    else send('error', 'uncaught: ' + e.message + ' @' + e.lineno + ':' + e.colno)
  }, true)
  addEventListener('unhandledrejection', (e) => send('error', 'rejection: ' + (e.reason?.stack || e.reason)))
  const original = console.error
  console.error = function (...args) {
    send('error', 'console: ' + args.map(String).join(' '))
    return original.apply(this, args)
  }
  try { send('storage', localStorage.length) } catch (e) { send('error', 'localStorage: ' + e) }
  new PerformanceObserver((list) => {
    for (const { name } of list.getEntries())
      if (/^(https?|wss?|ftp):/.test(name)) send('remote', name)
  }).observe({ type: 'resource', buffered: true })
})()
"""

// Runs in an isolated world: it shares the DOM, but no globals, with the app.
let tools = """
globalThis.$ = (s) => document.querySelector(s)
globalThis.$$ = (s) => [...document.querySelectorAll(s)]
globalThis.until = async (what, fn, ms = 12000) => {
  const end = performance.now() + ms
  let error
  for (;;) {
    try { const v = await fn(); error = null; if (v) return v } catch (e) { error = e }
    if (performance.now() > end) throw Error('timed out: ' + what + (error ? ' (' + error + ')' : ''))
    await new Promise((r) => setTimeout(r, 20))
  }
}
globalThis.button = (name, scope = 'body') =>
  $$(scope + ' button').find((b) => (b.getAttribute('aria-label') ?? b.textContent.trim()) === name && b.getClientRects().length)
// Centre of an element, only once it is what a real click there would hit.
globalThis.target = (find) => until('clickable ' + find, () => {
  const el = find()
  if (!el || el.disabled) return
  const r = el.getBoundingClientRect(), x = r.x + r.width / 2, y = r.y + r.height / 2
  const hit = document.elementFromPoint(x, y)
  return hit && (el.contains(hit) || hit.closest('[data-id]') === el) && { x, y }
})
globalThis.views = () => $$('.im-scene,.im-angle-stack canvas').map((c) => c.dataset.seconds)
document.addEventListener('loadstart', ({ target: v }) => {
  if (!v.requestVideoFrameCallback) return
  v.frames = 0
  const note = (_, meta) => {
    v.shown = Math.round(meta.mediaTime * 30)
    v.frames++
    v.requestVideoFrameCallback(note)
  }
  v.requestVideoFrameCallback(note)
}, true)
"""

final class QuietWindow: NSWindow {
  override var canBecomeKey: Bool { false }
  override var canBecomeMain: Bool { false }
}
final class ClickableView: WKWebView {
  // The window is never key, and AppKit otherwise swallows such a first click.
  override func acceptsFirstMouse(for event: NSEvent?) -> Bool { true }
}

@MainActor
final class Check: NSObject, WKNavigationDelegate, WKScriptMessageHandler {
  let index: URL
  let store = WKWebsiteDataStore.nonPersistent()
  let sink: Sink
  let world = WKContentWorld.world(name: "qa")
  let window: QuietWindow
  var web: ClickableView!
  var errors: [String] = []
  var remote: [String] = []
  var firstStorage: Int?
  var failed = 0

  init(index: URL) throws {
    self.index = index
    sink = try Sink()
    let size = NSSize(width: 1440, height: 900)
    let origin = NSScreen.main?.visibleFrame.origin ?? .zero
    window = QuietWindow(
      contentRect: NSRect(origin: origin, size: size), styleMask: .borderless, backing: .buffered, defer: false)
    super.init()
    window.isReleasedWhenClosed = false
    window.isOpaque = false
    window.hasShadow = false
    window.ignoresMouseEvents = true
    window.isExcludedFromWindowsMenu = true
    window.collectionBehavior = [.canJoinAllSpaces, .stationary, .ignoresCycle, .fullScreenAuxiliary]
    // WebKit sets document.hidden and stops requestAnimationFrame when AppKit
    // reports a window as occluded. That always happens offscreen, and can when
    // covered. So this one sits above the others, nearly transparent and click-through.
    window.alphaValue = 0.01
    window.level = .statusBar
  }

  // MARK: Page control

  func open(_ hash: String) async throws {
    close()
    let config = WKWebViewConfiguration()
    config.websiteDataStore = store
    config.mediaTypesRequiringUserActionForPlayback = []
    let user = config.userContentController
    user.add(self, contentWorld: .page, name: "qa")
    user.addUserScript(
      WKUserScript(source: pageHooks, injectionTime: .atDocumentStart, forMainFrameOnly: true, in: .page))
    user.addUserScript(
      WKUserScript(source: tools, injectionTime: .atDocumentStart, forMainFrameOnly: true, in: world))
    web = ClickableView(frame: NSRect(origin: .zero, size: window.frame.size), configuration: config)
    web.navigationDelegate = self
    window.contentView = web
    window.orderFrontRegardless()
    let url = URL(string: index.absoluteString + "#" + hash)!
    web.loadFileURL(url, allowingReadAccessTo: index.deletingLastPathComponent())
    try await ready()
  }
  func ready() async throws {
    // Poll natively: script calls fail while the new document is being committed.
    let end = Date().addingTimeInterval(20)
    while Date() < end {
      if let ok = try? await run("return !!$('#root > .shell') && document.readyState === 'complete'") as? Bool, ok {
        try await run(
          "await document.fonts.ready; await until('visible page', () => !document.hidden, 5000)")
        return
      }
      try await Task.sleep(for: .milliseconds(50))
    }
    throw Failure("the app did not start: #root > .shell never appeared")
  }
  func close() {
    guard web != nil else { return }
    web.stopLoading()
    web.navigationDelegate = nil
    web.configuration.userContentController.removeAllScriptMessageHandlers()
    window.contentView = nil
    web = nil
  }
  @discardableResult
  func run(_ body: String, _ args: Object = [:]) async throws -> Any? {
    do {
      return try await web.callAsyncJavaScript(body, arguments: args, in: nil, contentWorld: world)
    } catch {
      let info = (error as NSError).userInfo
      throw Failure(info["WKJavaScriptExceptionMessage"] as? String ?? error.localizedDescription)
    }
  }
  func object(_ body: String, _ args: Object = [:]) async throws -> Object {
    guard let value = try await run(body, args) as? Object else { throw Failure("unexpected script result") }
    return value
  }
  /// A real AppKit click, so WebKit creates trusted pointer events.
  func click(_ find: String) async throws {
    let at = try await object("return await target(() => \(find))")
    let point = NSPoint(x: at["x"] as! Double, y: Double(web.bounds.height) - (at["y"] as! Double))
    for type in [NSEvent.EventType.mouseMoved, .leftMouseDown, .leftMouseUp] {
      let event = NSEvent.mouseEvent(
        with: type, location: point, modifierFlags: [], timestamp: ProcessInfo.processInfo.systemUptime,
        windowNumber: window.windowNumber, context: nil, eventNumber: 0,
        clickCount: type == .mouseMoved ? 0 : 1, pressure: type == .leftMouseDown ? 1 : 0)!
      if type == .mouseMoved { web.mouseMoved(with: event) } else { window.sendEvent(event) }
      try await Task.sleep(for: .milliseconds(20))
    }
  }
  func press(_ name: String, in scope: String = "body") async throws {
    try await click("button('\(name)', '\(scope)')")
  }
  func pause() async throws {
    if try await run("return !!button('Pause playback')") as? Bool == true { try await press("Pause playback") }
    try await run("await until('paused clock', () => button('Play'))")
  }
  /// Range of brightness in the composited picture of one element.
  func contrast(_ selector: String) async throws -> Int {
    let r = try await object("const r = $(s).getBoundingClientRect(); return {x: r.x, y: r.y, w: r.width, h: r.height}", ["s": selector])
    let config = WKSnapshotConfiguration()
    config.rect = NSRect(x: r["x"] as! Double, y: r["y"] as! Double, width: r["w"] as! Double, height: r["h"] as! Double)
    config.snapshotWidth = 160
    let image = try await web.takeSnapshot(configuration: config)
    guard let cg = image.cgImage(forProposedRect: nil, context: nil, hints: nil) else { throw Failure("no snapshot") }
    var data = [UInt8](repeating: 0, count: 160 * 100)
    data.withUnsafeMutableBytes { bytes in
      let g = CGContext(
        data: bytes.baseAddress, width: 160, height: 100, bitsPerComponent: 8, bytesPerRow: 160,
        space: CGColorSpaceCreateDeviceGray(), bitmapInfo: CGImageAlphaInfo.none.rawValue)
      g?.draw(cg, in: CGRect(x: 0, y: 0, width: 160, height: 100))
    }
    let sorted = data.sorted()  // ignore the outer 2% so a stray glyph cannot pass
    return Int(sorted[sorted.count * 98 / 100]) - Int(sorted[sorted.count * 2 / 100])
  }

  // MARK: Delegates

  func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
    guard let body = message.body as? [String: String], let kind = body["kind"], let text = body["text"] else { return }
    switch kind {
    case "storage": if firstStorage == nil { firstStorage = Int(text) }
    case "remote": remote.append(text)
    default: errors.append(text)
    }
  }
  func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction) async -> WKNavigationActionPolicy {
    guard let url = action.request.url else { return .cancel }
    if url.isFileURL || url.scheme == "about" { return .allow }
    remote.append("navigation: " + url.absoluteString)
    return .cancel
  }
  func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
    errors.append("navigation: " + error.localizedDescription)
  }
  func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
    errors.append("navigation: " + error.localizedDescription)
  }
  func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
    errors.append("the web content process terminated")
  }

  // MARK: Checks

  func check(_ name: String, _ body: () async throws -> String) async {
    let start = Date()
    let before = errors.count
    var detail: String
    var ok = true
    do {
      detail = try await body()
      try expect(errors.count == before, "runtime errors: " + errors[before...].joined(separator: " | "))
    } catch {
      ok = false
      detail = "\(error)"
      if errors.count > before { detail += " [errors: " + errors[before...].joined(separator: " | ") + "]" }
    }
    if !ok { failed += 1 }
    log("\(ok ? "PASS" : "FAIL")  \(name): \(detail) (\(String(format: "%.1f", Date().timeIntervalSince(start))) s)")
  }

  func map() async throws -> String {
    try await open("map/VES-001")
    try await pause()
    let count = try await run("await until('markers', () => $$('svg.scene g.map-feature[data-id]').length > 20); return $$('svg.scene g.map-feature[data-id]').length") as? Int ?? 0
    let id = try await run(
      """
      return await until('an uncovered vessel', () => $$('svg.scene g.map-feature[data-id^="VES-"]').find((g) => {
        const r = g.getBoundingClientRect(), hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)
        return g.dataset.id !== 'VES-001' && hit?.closest('[data-id]') === g
      })?.dataset.id)
      """) as! String
    try await click("$('svg.scene g.map-feature[data-id=\"\(id)\"]')")
    try await run("await until('selection of ' + id, () => location.hash === '#map/' + id && $('.inspector .id-text').textContent === id)", ["id": id])
    let light = try await contrast(".op-map")
    try expect(light > 25, "the map picture is blank (contrast \(light))")
    return "\(count) objects, clicked \(id), route and inspector agree, contrast \(light)"
  }

  func workspaces() async throws -> String {
    try await open("map/VES-001")
    try await pause()
    try await press("Graph", in: ".top-nav")
    let nodes = try await run("await until('graph', () => $$('.gx-node').length > 3 && location.hash.startsWith('#graph/')); return $$('.gx-node').length") as? Int ?? 0
    let graph = try await contrast(".gx-root")
    try expect(graph > 10, "the graph picture is blank (contrast \(graph))")
    try await press("Timeline", in: ".top-nav")
    let r = try await object(
      """
      await until('timeline', () => $$('.an-list .an-item').length > 2 && $$('.an-mk').length)
      const item = $$('.an-list .an-item')[2]
      item.scrollIntoView({ block: 'center' })
      return { events: $$('.an-list .an-item').length, time: item.querySelector('.an-item-time').textContent.replace(/Z$/, '') }
      """)
    try await click("$$('.an-list .an-item')[2].querySelector('.an-row-main')")
    try await run("await until('event seek to ' + t, () => $('.transport-clock strong').textContent === t)", ["t": r["time"]!])
    try await press("Map", in: ".top-nav")
    try await run("await until('map again', () => $('svg.scene') && !$('.an-root') && location.hash.startsWith('#map/'))")
    try await press("Graph", in: ".top-nav")
    try await run("await until('graph kept', () => $$('.gx-node').some((n) => n.getClientRects().length))")
    return "\(nodes) graph nodes, \(r["events"]!) events, event click seeks to \(r["time"]!), Map and Graph reopen"
  }

  func storage() async throws -> String {
    try expect(!store.isPersistent, "the data store is persistent")
    try expect(firstStorage == 0, "localStorage was not empty at first launch: \(String(describing: firstStorage))")
    let saved = "JSON.parse(localStorage.getItem('asteria.v1.bookmarks') ?? '[]').includes('VES-001')"
    try await open("map/VES-001")
    try expect(try await run("return \(saved)") as? Bool == false, "already saved before the test")
    try await press("Save object")
    try await run("await until('write', () => \(saved))")
    _ = web.reload()
    // Wait for the new document, not the one being replaced.
    try await Task.sleep(for: .milliseconds(300))
    try await ready()
    try await run("await until('read after reload', () => \(saved) && button('Remove from saved objects'))")
    try await open("map/VES-001")
    try await run("await until('read in a new view', () => \(saved) && button('Remove from saved objects'))")
    try await press("Remove from saved objects")
    try await run("await until('removal', () => !\(saved))")
    return "app write survives reload and a new web view in the in-memory store; starts empty"
  }

  func imagery() async throws -> String {
    try await open("map/VES-001")
    try await press("View footage")
    let synced = "(() => { const t = views(); return t.length === 3 && t[0] && t.every((x) => x === t[0]) })()"
    try await run("await until('3D scene', () => { if ($('.im-stage .im-message[role=status]')) throw Error('app reports 3D view unavailable'); return $('.im-scene') && !$('.im-stage .im-message') }, 30000)")
    try await run("await until('three synchronized canvases', () => \(synced))")
    let live = try await object(
      """
      const first = Number(views()[0]), begin = performance.now()
      let samples = 0, bad = 0, distinct = new Set()
      while (performance.now() - begin < 1500) {
        await new Promise((r) => requestAnimationFrame(r))
        samples++; distinct.add(views()[0])
        if (!\(synced)) bad++
      }
      return { bad, samples, updates: distinct.size, moved: Number(views()[0]) - first }
      """)
    try expect(live["bad"] as? Int == 0, "canvas times differed in \(live["bad"]!) of \(live["samples"]!) animation frames")
    try expect((live["moved"] as? Double ?? 0) > 0.5, "the live scene did not advance: \(live)")
    try await pause()
    try await run(
      """
      const input = $('input[aria-label="Exercise time"]')
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, '16946')
      input.dispatchEvent(new Event('input', { bubbles: true }))
      await until('paused seek on all canvases', () => views().length === 3 && views().every((t) => t === '16946'))
      """)
    var looks: [String] = []
    for (name, mode) in [("Drone", "drone"), ("Satellite", "orbital"), ("External 3D", "external")] {
      try await press(name, in: ".im-top")
      try await run("await until(mode, () => $('.im-root').dataset.mode === mode && views().length === 3 && views().every((t) => t === '16946')); await new Promise((r) => setTimeout(r, 250))", ["mode": mode])
      let main = try await contrast(".im-stage")
      let side = try await run(
        """
        return $$('.im-angle-stack canvas').map((c) => {
          const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data
          let lo = 255, hi = 0
          for (let i = 0; i < d.length; i += 196) { lo = Math.min(lo, d[i]); hi = Math.max(hi, d[i]) }
          return hi - lo
        })
        """) as? [Int] ?? []
      try expect(main > 25 && side.count == 2 && side.allSatisfy { $0 > 25 }, "\(name) has a blank view: main \(main), side \(side)")
      looks.append("\(name) \(main)/\(side.map(String.init).joined(separator: "/"))")
    }
    let gpu = try await run(
      """
      const gl = $('.im-scene').getContext('webgl2')
      if (!gl || gl.isContextLost() || gl.getError()) throw Error('no healthy WebGL2 context')
      const info = gl.getExtension('WEBGL_debug_renderer_info')
      return gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER)
      """) as! String
    return "WebGL2 on \(gpu); 3 canvases equal in \(live["samples"]!) frames (\(live["updates"]!) updates in 1.5 s) and at 16946 paused; contrast \(looks.joined(separator: ", "))"
  }

  /// Wait until picture, counter and player agree, as in tests/imagery.mjs.
  func showing(_ frame: Int) async throws {
    try await run(
      """
      let got
      const state = () => { const v = $('video'); return [v.shown, Number($('[aria-label="Recording frame"]').value), v.paused, getComputedStyle(v).visibility].join() }
      try { await until('', () => (got = state()) === [frame, frame, true, 'visible'].join(), 5000) }
      catch { throw Error('expected frame ' + frame + ', got shown,slider,paused,visibility ' + got) }
      """, ["frame": frame])
  }
  func playing(_ width: Int, _ seconds: Int) async throws -> Object {
    let r = try await object(
      """
      const v = await until('decoded video', () => { const v = $('video'); if (v?.error) throw Error('media error ' + v.error.code + ' ' + v.error.message); return v?.readyState >= 2 && v })
      if (!v.requestVideoFrameCallback) throw Error('requestVideoFrameCallback is missing')
      await until('autoplay', () => !v.paused && v.currentTime > 0.04 && v.frames > 1)
      const t = v.currentTime, n = v.frames, at = performance.now(), q = v.getVideoPlaybackQuality(), d = q.droppedVideoFrames
      await new Promise((r) => setTimeout(r, 1000))
      const wall = (performance.now() - at) / 1000
      return { w: v.videoWidth, h: v.videoHeight, d: v.duration, rate: (v.currentTime - t) / wall, fps: (v.frames - n) / wall, drops: v.getVideoPlaybackQuality().droppedVideoFrames - d }
      """)
    try expect(r["w"] as? Int == width && r["h"] as? Int == 1080 && abs((r["d"] as! Double) - Double(seconds)) < 0.05, "unexpected media: \(r)")
    try expect((r["rate"] as! Double) > 0.8, "playback is slower than real time: \(r)")
    return r
  }
  func summary(_ name: String, _ r: Object) -> String {
    String(format: "%@ %.2f× %.0f fps %d dropped", name, r["rate"] as! Double, r["fps"] as! Double, r["drops"] as? Int ?? -1)
  }

  func recordings() async throws -> String {
    try await open("imagery/VES-001")
    try await press("Recordings")
    var out: [String] = []
    let scope = ".im-archive"
    for name in ["Drone", "Satellite", "External 3D", "Compare"] {
      if name != "Drone" {
        try await press(name, in: scope)
        // Stepping left the player paused, and the app carries that across.
        try await run("await until('ready', () => $('video')?.readyState >= 2 && getComputedStyle($('video')).visibility === 'visible')")
        try await press("Play recording", in: scope)
      }
      out.append(summary(name, try await playing(name == "Compare" ? 2880 : 1920, 30)))
      try await press("Pause recording", in: scope)
      try await run("await until('paused', () => $('video').paused && !$('video').seeking)")
      try await run(
        """
        const input = $('[aria-label="Recording frame"]')
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, '100')
        input.dispatchEvent(new Event('input', { bubbles: true }))
        """)
      try await showing(100)
      for frame in 101...103 {
        try await press("Next frame", in: scope)
        try await showing(frame)
      }
      try await press("Previous frame", in: scope)
      try await showing(102)
      let light = try await contrast(".im-film")
      try expect(light > 25, "\(name) picture is blank (contrast \(light))")
    }
    return out.joined(separator: ", ") + "; exact frames 100-103 and back on each"
  }

  func range() async throws -> String {
    try await open("range")
    try await run("await until('range 3D', () => $('.rg-display')?.dataset.renderer === '3d', 26000)")
    try await click("$('.rg-example')")
    return "3D renderer; " + summary("demo clip", try await playing(1920, 20))
  }

  /// WebKit does not say which decoder it picked. Prove that VideoToolbox accepts
  /// each stream when hardware decoding is *required*, and ask WebKit's own view.
  func hardware() async throws -> String {
    let folder = index.deletingLastPathComponent().appendingPathComponent("recordings")
    let files = try FileManager.default.contentsOfDirectory(at: folder, includingPropertiesForKeys: nil)
      .filter { $0.pathExtension == "mp4" }.sorted { $0.path < $1.path }
    try expect(files.count == 5, "expected 5 recordings, found \(files.count)")
    for file in files {
      guard let track = try await AVURLAsset(url: file).loadTracks(withMediaType: .video).first,
        let format = try await track.load(.formatDescriptions).first
      else { throw Failure("no video track in " + file.lastPathComponent) }
      var session: VTDecompressionSession?
      let status = VTDecompressionSessionCreate(
        allocator: nil, formatDescription: format,
        decoderSpecification: [kVTVideoDecoderSpecification_RequireHardwareAcceleratedVideoDecoder: true] as CFDictionary,
        imageBufferAttributes: nil, outputCallback: nil, decompressionSessionOut: &session)
      if let session { VTDecompressionSessionInvalidate(session) }
      try expect(status == noErr, "\(file.lastPathComponent) has no hardware decoder (OSStatus \(status))")
    }
    let info = try await object(
      """
      const r = []
      for (const width of [1920, 2880]) {
        const i = await navigator.mediaCapabilities.decodingInfo({ type: 'file', video: { contentType: 'video/mp4; codecs="avc1.640033"', width, height: 1080, bitrate: 2e7, framerate: 30 } })
        r.push(width + ': supported ' + i.supported + ', smooth ' + i.smooth + ', power efficient ' + i.powerEfficient)
      }
      return { text: r.join('; ') }
      """)
    return "VideoToolbox accepts all 5 files with hardware required; WebKit reports \(info["text"]!)"
  }

  func offline() async throws -> String {
    let seen = sink.requests
    try expect(seen.isEmpty && remote.isEmpty, "remote requests: " + (seen + remote).joined(separator: " | "))
    // Prove the detector works. The reserved .invalid name goes to the loopback proxy only.
    _ = try await web.callAsyncJavaScript(
      "try { await fetch('https://canary.invalid/', { mode: 'no-cors' }) } catch {}", arguments: [:], in: nil, contentWorld: .page)
    for _ in 0..<100 where sink.requests.isEmpty { try await Task.sleep(for: .milliseconds(20)) }
    try expect(sink.requests.contains { $0.contains("canary.invalid") }, "the request detector missed its own canary")
    return "none during the run; detector confirmed with a loopback canary"
  }

  func main() async -> Int32 {
    do {
      let port = try await sink.start()
      var proxy = ProxyConfiguration(httpCONNECTProxy: .hostPort(host: "127.0.0.1", port: port))
      proxy.allowFailover = false
      store.proxyConfigurations = [proxy]
    } catch {
      log("FAIL  setup: \(error)")
      return 2
    }
    await check("Map and selection", map)
    await check("Graph and Timeline", workspaces)
    await check("Storage", storage)
    await check("WebGL2 imagery", imagery)
    await check("Recordings", recordings)
    await check("Range", range)
    await check("Hardware decoding", hardware)
    await check("Remote requests", offline)
    await check("Runtime errors and focus") {
      // Read before closing: catches errors raised between checks too.
      try expect(errors.isEmpty, errors.joined(separator: " | "))
      try expect(!NSApp.isActive && !window.isKeyWindow, "the harness took focus")
      return "no errors; the harness never became active or key"
    }
    close()
    window.close()
    sink.stop()
    log(failed == 0 ? "All WKWebView checks passed." : "\(failed) check(s) failed.")
    return failed == 0 ? 0 : 1
  }
}

guard CommandLine.arguments.count == 2 else {
  log("usage: WebKitCheck path/to/index.html")
  exit(2)
}
let index = URL(fileURLWithPath: CommandLine.arguments[1]).standardizedFileURL
guard FileManager.default.isReadableFile(atPath: index.path) else {
  log("Cannot read " + index.path)
  exit(2)
}
// Runs off the main thread, so it also ends a blocked run.
DispatchQueue.global().asyncAfter(deadline: .now() + 180) {
  log("FAIL  watchdog: stopped after 180 s")
  exit(3)
}
let app = NSApplication.shared
app.setActivationPolicy(.accessory)
Task { @MainActor in
  let system = ProcessInfo.processInfo.operatingSystemVersionString
  let webkit = Bundle(for: WKWebView.self).infoDictionary?["CFBundleVersion"] ?? "?"
  log("macOS \(system), WebKit \(webkit), \(index.path)")
  do { exit(await (try Check(index: index)).main()) } catch {
    log("FAIL  setup: \(error)")
    exit(2)
  }
}
app.run()
