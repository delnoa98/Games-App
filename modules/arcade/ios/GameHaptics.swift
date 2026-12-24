import CoreHaptics

final class GameHaptics {
  private var engine: CHHapticEngine?
  private var lastStart: TimeInterval = 0

  init() {
    guard CHHapticEngine.capabilitiesForHardware().supportsHaptics else { return }
    engine = try? CHHapticEngine()
    engine?.playsHapticsOnly = true
    engine?.isAutoShutdownEnabled = true
    engine?.resetHandler = { [weak self] in try? self?.engine?.start() }
  }

  /// The web's vibration list: buzz, pause, buzz... in milliseconds. Browsers only have one strength,
  /// so the length of a buzz decides how hard it lands: short ones tick, long ones rumble.
  func play(_ pattern: [Double]) {
    var at = 0.0
    var events: [CHHapticEvent] = []
    for (i, ms) in pattern.enumerated() {
      let seconds = min(max(ms.isFinite ? ms : 0, 0), 1000) / 1000
      if i % 2 == 0 && seconds > 0 {
        let strength = Float(min(1, 0.35 + seconds * 9))
        events.append(event(at, strength, seconds < 0.03 ? 0.75 : 0.4, seconds < 0.03 ? 0 : seconds))
      }
      at += seconds
    }
    run(events)
  }

  func play(named name: String) {
    switch name {
    case "tick": run([event(0, 0.45, 0.9, 0)])
    case "gun": run([event(0, 0.6, 0.65, 0)])
    case "shot": run([event(0, 1, 0.55, 0), event(0.02, 0.45, 0.2, 0.07)])
    case "bat": run([event(0, 1, 1, 0), event(0.015, 0.5, 0.35, 0.06)])
    case "hurt": run([event(0, 0.9, 0.15, 0.12), event(0.15, 0.5, 0.1, 0.1)])
    case "thud": run([event(0, 1, 0.1, 0), event(0.01, 0.7, 0.1, 0.13)])
    case "boom": run([event(0, 1, 0.2, 0), event(0.02, 0.9, 0.05, 0.22), event(0.24, 0.45, 0.05, 0.25)])
    case "win": run([event(0, 0.6, 0.6, 0), event(0.11, 0.75, 0.6, 0), event(0.22, 1, 0.6, 0)])
    default: break
    }
  }

  private func event(_ at: Double, _ strength: Float, _ sharp: Float, _ length: Double) -> CHHapticEvent {
    let p = [CHHapticEventParameter(parameterID: .hapticIntensity, value: strength), CHHapticEventParameter(parameterID: .hapticSharpness, value: sharp)]
    return length > 0 ? CHHapticEvent(eventType: .hapticContinuous, parameters: p, relativeTime: at, duration: length)
      : CHHapticEvent(eventType: .hapticTransient, parameters: p, relativeTime: at)
  }

  private func run(_ events: [CHHapticEvent]) {
    let now = ProcessInfo.processInfo.systemUptime
    // Automatic guns fire faster than a hand can feel, and overlapping buzzes turn to mush.
    guard let engine, !events.isEmpty, now - lastStart > 0.045 else { return }
    lastStart = now
    do {
      try engine.start()
      try engine.makePlayer(with: CHHapticPattern(events: events, parameters: [])).start(atTime: CHHapticTimeImmediate)
    } catch {}
  }
}
