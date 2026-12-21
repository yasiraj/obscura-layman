// Obscura Layman app icon generator.
//
//   swift macos/icon/generate-icon.swift [output-directory]
//
// Draws each size directly from the vector emblem in src/branding/paths.ts and
// packs them with iconutil. Writes ObscuraLayman.icns and ObscuraLayman-1024.png.
// Artwork space is 1024 x 1024, following the macOS icon grid.

import AppKit

let sRGB = CGColorSpace(name: CGColorSpace.sRGB)!

func color(_ hex: UInt32, _ alpha: CGFloat = 1) -> CGColor {
    CGColor(colorSpace: sRGB, components: [
        CGFloat((hex >> 16) & 0xff) / 255, CGFloat((hex >> 8) & 0xff) / 255, CGFloat(hex & 0xff) / 255, alpha,
    ])!
}

func P(_ x: CGFloat, _ y: CGFloat) -> CGPoint { CGPoint(x: x, y: y) }

/// Rounded square with continuous-curvature corners.
func squircle(_ rect: CGRect, radius r: CGFloat) -> CGPath {
    let path = CGMutablePath()
    let corners: [(CGPoint, CGVector, CGVector)] = [
        (P(rect.maxX, rect.maxY), CGVector(dx: 1, dy: 0), CGVector(dx: 0, dy: -1)),
        (P(rect.maxX, rect.minY), CGVector(dx: 0, dy: -1), CGVector(dx: -1, dy: 0)),
        (P(rect.minX, rect.minY), CGVector(dx: -1, dy: 0), CGVector(dx: 0, dy: 1)),
        (P(rect.minX, rect.maxY), CGVector(dx: 0, dy: 1), CGVector(dx: 1, dy: 0)),
    ]
    for (i, (c, u, v)) in corners.enumerated() {
        func q(_ back: CGFloat, _ on: CGFloat) -> CGPoint {
            P(c.x - u.dx * back * r + v.dx * on * r, c.y - u.dy * back * r + v.dy * on * r)
        }
        if i == 0 { path.move(to: q(1.5287, 0)) } else { path.addLine(to: q(1.5287, 0)) }
        path.addCurve(to: q(0.6315, 0.0749), control1: q(1.0885, 0), control2: q(0.8684, 0))
        path.addCurve(to: q(0.0749, 0.6315), control1: q(0.3728, 0.1691), control2: q(0.1691, 0.3728))
        path.addCurve(to: q(0, 1.5287), control1: q(0, 0.8684), control2: q(0, 1.0885))
    }
    path.closeSubpath()
    return path
}

/// The emblem, in the coordinates of the supplied artwork (y points down).
func emblem() -> CGPath {
    let path = CGMutablePath()
    let shapes: [[CGPoint]] = [
        [P(418.2, 265.5), P(518, 311.3), P(505.3, 339.3), P(418.2, 300), P(331.3, 339.3), P(318.3, 311.3)],
        [P(418.2, 319.5), P(505, 359), P(505, 477), P(331.7, 477), P(331.7, 359)],
        [P(363, 402), P(363, 420.5), P(473.7, 420.5), P(473.7, 402)],
    ]
    for points in shapes {
        path.addLines(between: points)
        path.closeSubpath()
    }
    return path
}

func drawIcon(_ ctx: CGContext, pixels: Int) {
    let scale = CGFloat(pixels) / 1024
    ctx.scaleBy(x: scale, y: scale)
    // Small sizes use a tighter margin and a larger emblem.
    let inset: CGFloat = pixels <= 32 ? 64 : pixels <= 128 ? 96 : 100
    let height: CGFloat = pixels <= 32 ? 640 : pixels <= 64 ? 560 : 510
    let side = 1024 - 2 * inset
    let body = squircle(CGRect(x: inset, y: inset, width: side, height: side), radius: side * 0.225)

    ctx.saveGState()
    ctx.setShadow(offset: CGSize(width: 0, height: -12 * scale), blur: 28 * scale, color: color(0x000000, 0.36))
    ctx.addPath(body)
    ctx.setFillColor(color(0xF1F1ED))
    ctx.fillPath()
    ctx.restoreGState()

    let mark = emblem(), box = mark.boundingBoxOfPath, k = height / box.height
    ctx.translateBy(x: 512, y: 512)
    ctx.scaleBy(x: k, y: -k)
    ctx.translateBy(x: -box.midX, y: -box.midY)
    ctx.addPath(mark)
    ctx.setFillColor(color(0x000000))
    ctx.fillPath(using: .evenOdd)
}

func png(pixels: Int) -> Data {
    let ctx = CGContext(data: nil, width: pixels, height: pixels, bitsPerComponent: 8, bytesPerRow: 0,
                        space: sRGB, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)!
    drawIcon(ctx, pixels: pixels)
    return NSBitmapImageRep(cgImage: ctx.makeImage()!).representation(using: .png, properties: [:])!
}

let fm = FileManager.default
let output = CommandLine.arguments.count > 1
    ? URL(fileURLWithPath: CommandLine.arguments[1], isDirectory: true)
    : URL(fileURLWithPath: #filePath).deletingLastPathComponent()
let work = fm.temporaryDirectory.appendingPathComponent("obscura-icon-\(UUID().uuidString)")
let iconset = work.appendingPathComponent("ObscuraLayman.iconset")

do {
    defer { try? fm.removeItem(at: work) }
    try fm.createDirectory(at: iconset, withIntermediateDirectories: true)
    try fm.createDirectory(at: output, withIntermediateDirectories: true)
    for points in [16, 32, 128, 256, 512] {
        for factor in [1, 2] {
            let suffix = factor == 2 ? "@2x" : ""
            try png(pixels: points * factor)
                .write(to: iconset.appendingPathComponent("icon_\(points)x\(points)\(suffix).png"))
        }
    }
    let icns = output.appendingPathComponent("ObscuraLayman.icns")
    let tool = Process()
    tool.executableURL = URL(fileURLWithPath: "/usr/bin/iconutil")
    tool.arguments = ["--convert", "icns", "--output", icns.path, iconset.path]
    try tool.run()
    tool.waitUntilExit()
    guard tool.terminationStatus == 0 else {
        throw NSError(domain: "iconutil", code: Int(tool.terminationStatus))
    }
    try png(pixels: 1024).write(to: output.appendingPathComponent("ObscuraLayman-1024.png"))
    print("Wrote \(icns.path)")
} catch {
    FileHandle.standardError.write(Data("Icon generation failed: \(error)\n".utf8))
    exit(1)
}
