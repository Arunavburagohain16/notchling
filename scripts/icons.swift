// Makes Bob's icons: the app icon (assets/icon/bob.icns, macOS squircle from the front render) and the
// menu bar template (electron/trayTemplate*.png, a black silhouette macOS tints for light/dark).
// swift scripts/icons.swift   (needs `iconutil`, part of Xcode's tools)
import AppKit

let root = URL(fileURLWithPath: CommandLine.arguments.count > 1 ? CommandLine.arguments[1] : ".")
func png(_ size: Int, _ draw: (CGContext) -> Void) -> Data {
  let rep = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: size, pixelsHigh: size, bitsPerSample: 8, samplesPerPixel: 4,
                             hasAlpha: true, isPlanar: false, colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0)!
  NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep: rep)
  draw(NSGraphicsContext.current!.cgContext)
  NSGraphicsContext.current = nil
  return rep.representation(using: .png, properties: [:])!
}

// App icon: Apple's grid, a 824 pt rounded square in a 1024 canvas, soft shadow, Bob's head and arms inside.
let render = NSImage(contentsOf: root.appendingPathComponent("assets/concept/view-front.png"))!
let crop = CGRect(x: 222, y: 1024 - 210 - 580, width: 580, height: 580)   // head to belly, AppKit's origin is bottom-left
func appIcon(_ size: Int) -> Data {
  png(size) { c in
    let s = CGFloat(size) / 1024, body = CGRect(x: 100 * s, y: 100 * s, width: 824 * s, height: 824 * s)
    let shape = CGPath(roundedRect: body, cornerWidth: 185 * s, cornerHeight: 185 * s, transform: nil)
    c.saveGState()
    c.setShadow(offset: CGSize(width: 0, height: -10 * s), blur: 28 * s, color: NSColor.black.withAlphaComponent(0.3).cgColor)
    c.addPath(shape); c.setFillColor(NSColor(white: 0.9, alpha: 1).cgColor); c.fillPath()
    c.restoreGState()
    c.addPath(shape); c.clip()
    render.draw(in: body, from: crop, operation: .copy, fraction: 1)
    let glow = CGGradient(colorsSpace: nil, colors: [NSColor.white.withAlphaComponent(0.18).cgColor, NSColor.clear.cgColor] as CFArray, locations: [0, 1])!
    c.drawLinearGradient(glow, start: CGPoint(x: 0, y: body.maxY), end: CGPoint(x: 0, y: body.midY), options: [])
  }
}
let set = root.appendingPathComponent("assets/icon/bob.iconset")
try? FileManager.default.createDirectory(at: set, withIntermediateDirectories: true)
for pt in [16, 32, 128, 256, 512] {
  try! appIcon(pt).write(to: set.appendingPathComponent("icon_\(pt)x\(pt).png"))
  try! appIcon(pt * 2).write(to: set.appendingPathComponent("icon_\(pt)x\(pt)@2x.png"))
}
try! appIcon(1024).write(to: root.appendingPathComponent("assets/icon/bob.png"))

// Menu bar: his silhouette (round-topped body, little arms) with the face cut out and two eyes left in.
func tray(_ size: Int) -> Data {
  png(size) { c in
    let u = CGFloat(size) / 18
    c.setFillColor(NSColor.black.cgColor)
    c.addPath(CGPath(roundedRect: CGRect(x: 4 * u, y: 1 * u, width: 10 * u, height: 16 * u), cornerWidth: 5 * u, cornerHeight: 5 * u, transform: nil))
    c.addEllipse(in: CGRect(x: 1.5 * u, y: 5 * u, width: 3.5 * u, height: 5.5 * u))
    c.addEllipse(in: CGRect(x: 13 * u, y: 5 * u, width: 3.5 * u, height: 5.5 * u))
    c.fillPath()
    c.setBlendMode(.clear)
    c.addPath(CGPath(roundedRect: CGRect(x: 5.5 * u, y: 8.5 * u, width: 7 * u, height: 6 * u), cornerWidth: 3 * u, cornerHeight: 3 * u, transform: nil))
    c.fillPath()
    c.setBlendMode(.normal)
    c.addEllipse(in: CGRect(x: 6.6 * u, y: 10.6 * u, width: 2 * u, height: 2 * u))
    c.addEllipse(in: CGRect(x: 9.4 * u, y: 10.6 * u, width: 2 * u, height: 2 * u))
    c.fillPath()
  }
}
try! tray(18).write(to: root.appendingPathComponent("electron/trayTemplate.png"))
try! tray(36).write(to: root.appendingPathComponent("electron/trayTemplate@2x.png"))
