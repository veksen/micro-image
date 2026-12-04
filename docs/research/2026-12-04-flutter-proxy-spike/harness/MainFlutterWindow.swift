import Cocoa
import FlutterMacOS

// Tried against the stall where the app stopped producing frames: float the
// window above others, on every Space. It did not fix it; the timer in main.dart
// stopped waiting on frames instead. Kept as it ran.
class MainFlutterWindow: NSWindow {
  override func awakeFromNib() {
    let flutterViewController = FlutterViewController()
    self.contentViewController = flutterViewController
    self.setFrame(NSRect(x: 40, y: 200, width: 640, height: 560), display: true)
    self.level = .floating
    self.collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary]

    RegisterGeneratedPlugins(registry: flutterViewController)

    super.awakeFromNib()
  }
}
