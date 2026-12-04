import AppKit

let size = NSSize(width: 1024, height: 1024)
let bitmap = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: 1024, pixelsHigh: 1024, bitsPerSample: 8, samplesPerPixel: 4, hasAlpha: true, isPlanar: false, colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0)!
NSGraphicsContext.saveGraphicsState()
NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep: bitmap)
NSColor(srgbRed: 56/255, green: 94/255, blue: 72/255, alpha: 1).setFill()
NSRect(origin: .zero, size: size).fill()
let text = "B" as NSString
let attributes: [NSAttributedString.Key: Any] = [
    .font: NSFont(name: "Georgia", size: 660) ?? NSFont.systemFont(ofSize: 660),
    .foregroundColor: NSColor(srgbRed: 250/255, green: 246/255, blue: 235/255, alpha: 1)
]
let bounds = text.size(withAttributes: attributes)
text.draw(at: NSPoint(x: (size.width - bounds.width) / 2, y: (size.height - bounds.height) / 2 + 20), withAttributes: attributes)
NSGraphicsContext.restoreGraphicsState()
guard let png = bitmap.representation(using: .png, properties: [:]) else {
    fatalError("Cannot render app icon")
}
try png.write(to: URL(fileURLWithPath: "ios/App/App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png"))
