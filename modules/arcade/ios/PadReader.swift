import GameController

/// One controller in the web's "standard" layout: axes are left x/y then right x/y with down as positive.
struct PadState: Equatable {
  var axes: [Float] = [0, 0, 0, 0]
  var buttons: [Float] = Array(repeating: 0, count: 17)
  static let names = ["A", "B", "X", "Y", "LB", "RB", "LT", "RT", "Select", "Start", "L3", "R3", "Up", "Down", "Left", "Right", "Home"]
}

final class PadReader {
  var onChange: ((PadState?) -> Void)?
  var onConnect: ((Bool) -> Void)?
  private(set) var connected = false
  private var current: GCController?
  private var queued = false
  private var watchers: [NSObjectProtocol] = []

  func start() {
    let center = NotificationCenter.default
    for name in [Notification.Name.GCControllerDidConnect, .GCControllerDidDisconnect] {
      watchers.append(center.addObserver(forName: name, object: nil, queue: .main) { [weak self] _ in self?.pick() })
    }
    pick()
  }

  func stop() {
    watchers.forEach(NotificationCenter.default.removeObserver)
    watchers.removeAll()
    current?.extendedGamepad?.valueChangedHandler = nil
    current = nil
    onChange = nil
    onConnect = nil
  }

  private func pick() {
    let next = GCController.controllers().first { $0.extendedGamepad != nil }
    guard next !== current else { return }
    current?.extendedGamepad?.valueChangedHandler = nil
    current = next
    connected = next != nil
    onConnect?(connected)
    guard let pad = next?.extendedGamepad else { onChange?(nil); return }
    pad.valueChangedHandler = { [weak self] _, _ in self?.queue() }
    send()
  }

  /// Both sticks and several buttons can change in the same moment; send them as one update.
  private func queue() {
    guard !queued else { return }
    queued = true
    DispatchQueue.main.async { [weak self] in
      self?.queued = false
      self?.send()
    }
  }

  private func send() {
    guard let p = current?.extendedGamepad else { return }
    var s = PadState()
    s.axes = [p.leftThumbstick.xAxis.value, -p.leftThumbstick.yAxis.value, p.rightThumbstick.xAxis.value, -p.rightThumbstick.yAxis.value]
    s.buttons = [
      p.buttonA.value, p.buttonB.value, p.buttonX.value, p.buttonY.value, p.leftShoulder.value, p.rightShoulder.value,
      p.leftTrigger.value, p.rightTrigger.value, p.buttonOptions?.value ?? 0, p.buttonMenu.value,
      p.leftThumbstickButton?.value ?? 0, p.rightThumbstickButton?.value ?? 0,
      p.dpad.up.value, p.dpad.down.value, p.dpad.left.value, p.dpad.right.value, 0,
    ]
    onChange?(s)
  }
}
