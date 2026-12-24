import GameController
import UIKit

/// One controller in the web's "standard" layout: axes are left x/y then right x/y with down as positive.
struct PadState: Equatable {
  var axes: [Float] = [0, 0, 0, 0]
  var buttons: [Float] = Array(repeating: 0, count: 17)
  static let names = ["A", "B", "X", "Y", "LB", "RB", "LT", "RT", "Select", "Start", "L3", "R3", "Up", "Down", "Left", "Right", "Home"]
}

/// Reads the whole controller 60 times a second while one is connected, so sticks and buttons held together always
/// arrive together. An update goes out when something changed, and a few times a second anyway so that a page
/// which reloaded or lost focus catches up while everything is held still.
final class PadReader: NSObject {
  var onChange: ((PadState?) -> Void)?
  var onConnect: ((Bool) -> Void)?
  private(set) var connected = false
  private var current: GCController?
  private var watchers: [NSObjectProtocol] = []
  private var link: CADisplayLink?
  private var sent: PadState?
  private var sentAt: CFTimeInterval = 0
  private var away = false

  func start() {
    let center = NotificationCenter.default
    for name in [Notification.Name.GCControllerDidConnect, .GCControllerDidDisconnect] {
      watchers.append(center.addObserver(forName: name, object: nil, queue: .main) { [weak self] _ in self?.pick() })
    }
    // Nothing may stay held while the app is in the background.
    watchers.append(center.addObserver(forName: UIApplication.willResignActiveNotification, object: nil, queue: .main) { [weak self] _ in
      guard let self else { return }
      self.away = true
      if self.current != nil { self.send(PadState()) }
    })
    watchers.append(center.addObserver(forName: UIApplication.didBecomeActiveNotification, object: nil, queue: .main) { [weak self] _ in
      self?.away = false
    })
    pick()
  }

  func stop() {
    watchers.forEach(NotificationCenter.default.removeObserver)
    watchers.removeAll()
    link?.invalidate() // the display link keeps this object alive until it is stopped
    link = nil
    current = nil
    onChange = nil
    onConnect = nil
  }

  private func pick() {
    let all = GCController.controllers().filter { $0.extendedGamepad != nil }
    // Stay with the controller in use when another one turns up.
    let next = all.first { $0 === current } ?? all.first
    guard next !== current else { return }
    current = next
    connected = next != nil
    sent = nil
    link?.invalidate()
    link = nil
    onConnect?(connected)
    guard next != nil else { onChange?(nil); return }
    let timer = CADisplayLink(target: self, selector: #selector(tick))
    timer.preferredFrameRateRange = CAFrameRateRange(minimum: 30, maximum: 60, preferred: 60)
    timer.add(to: .main, forMode: .common) // keeps running while a finger is on the screen
    link = timer
    tick()
  }

  @objc private func tick() {
    guard !away, let pad = current?.extendedGamepad else { return }
    let now = read(pad)
    if now != sent || CACurrentMediaTime() - sentAt > 0.25 { send(now) }
  }

  private func send(_ state: PadState) {
    sent = state
    sentAt = CACurrentMediaTime()
    onChange?(state)
  }

  private func read(_ p: GCExtendedGamepad) -> PadState {
    var s = PadState()
    s.axes = [p.leftThumbstick.xAxis.value, -p.leftThumbstick.yAxis.value, p.rightThumbstick.xAxis.value, -p.rightThumbstick.yAxis.value]
    s.buttons = [
      p.buttonA.value, p.buttonB.value, p.buttonX.value, p.buttonY.value, p.leftShoulder.value, p.rightShoulder.value,
      p.leftTrigger.value, p.rightTrigger.value, p.buttonOptions?.value ?? 0, p.buttonMenu.value,
      p.leftThumbstickButton?.value ?? 0, p.rightThumbstickButton?.value ?? 0,
      p.dpad.up.value, p.dpad.down.value, p.dpad.left.value, p.dpad.right.value, 0,
    ]
    return s
  }
}
