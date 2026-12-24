import SwiftUI
import UIKit

/// Reports where the fold crosses the screen while the phone is half open, or nil when it's flat or closed.
final class FoldProbe {
  private let host: UIHostingController<AnyView>
  var view: UIView { host.view }

  init(_ changed: @escaping (CGRect?) -> Void) {
    if #available(iOS 27.1, *) {
      host = UIHostingController(rootView: AnyView(Probe(changed: changed).ignoresSafeArea()))
    } else {
      host = UIHostingController(rootView: AnyView(EmptyView()))
    }
    host.view.backgroundColor = .clear
    host.view.isUserInteractionEnabled = false
  }

  func attach(to view: UIView) {
    var next: UIResponder? = view
    while let r = next, !(r is UIViewController) { next = r.next }
    let parent = next as? UIViewController ?? view.window?.rootViewController
    parent?.addChild(host)
    view.insertSubview(host.view, at: 0)
    host.view.frame = view.bounds
    if parent != nil { host.didMove(toParent: parent) }
  }

  func detach() {
    host.willMove(toParent: nil)
    host.view.removeFromSuperview()
    host.removeFromParent()
  }

  @available(iOS 27.1, *)
  private struct Probe: View {
    let changed: (CGRect?) -> Void
    var body: some View {
      GeometryReader { proxy in
        let fold = proxy.reservedRegions(kind: .division).first?.frame
        Color.clear.onChange(of: fold, initial: true) { _, now in changed(now) }
      }
    }
  }
}

/// Two sticks and the buttons this game uses, for the flat half of a folded phone. Sticks start wherever the thumb lands.
final class FoldPad: UIView {
  var onChange: ((PadState?) -> Void)?
  private var state = PadState()
  private struct Key { let index: Int; let view: UILabel }
  private var keys: [Key] = []
  private struct Stick { var center: CGPoint; let axis: Int; let ring: UIView; let knob: UIView }
  private var sticks: [UITouch: Stick] = [:]
  private var held: [UITouch: Int] = [:]
  private let tap = UIImpactFeedbackGenerator(style: .light)
  private let hints = [UILabel(), UILabel()]
  private let hasRight: Bool

  init(controls: [[String]]) {
    let names = controls.compactMap(\.first)
    hasRight = names.contains("Right stick")
    super.init(frame: .zero)
    backgroundColor = UIColor(red: 0.07, green: 0.075, blue: 0.11, alpha: 1)
    isMultipleTouchEnabled = true
    for (i, hint) in hints.enumerated() {
      hint.text = controls.first { $0.first == (i == 0 ? "Left stick" : "Right stick") }?.last ?? (i == 0 ? "Move" : "")
      hint.textColor = UIColor(white: 1, alpha: 0.3)
      hint.font = .systemFont(ofSize: 15, weight: .semibold)
      hint.textAlignment = .center
      addSubview(hint)
    }
    for control in controls where control.count == 2 {
      guard let index = PadState.names.firstIndex(of: control[0]) else { continue }
      let label = UILabel()
      label.text = control[1]
      label.textColor = .white
      label.font = .systemFont(ofSize: 14, weight: .bold)
      label.numberOfLines = 2
      label.adjustsFontSizeToFitWidth = true
      label.minimumScaleFactor = 0.6
      label.textAlignment = .center
      label.backgroundColor = Self.tint(index).withAlphaComponent(0.28)
      label.layer.borderColor = Self.tint(index).cgColor
      label.layer.borderWidth = 2
      label.layer.masksToBounds = true
      addSubview(label)
      keys.append(Key(index: index, view: label))
    }
  }
  required init?(coder: NSCoder) { nil }

  private static func tint(_ index: Int) -> UIColor {
    switch index {
    case 0: .systemGreen
    case 1: .systemRed
    case 2: .systemBlue
    case 3: .systemYellow
    case 7: .systemOrange
    default: .systemGray
    }
  }

  override func layoutSubviews() {
    super.layoutSubviews()
    let inset = safeAreaInsets
    let area = bounds.inset(by: UIEdgeInsets(top: 10, left: max(12, inset.left), bottom: max(10, inset.bottom), right: max(12, inset.right)))
    // Face buttons go bottom right under the thumb, triggers above them, and the rest in a row across the top.
    let main = keys.filter { [0, 1, 2, 3, 5, 7].contains($0.index) }, rest = keys.filter { ![0, 1, 2, 3, 5, 7].contains($0.index) }
    let size = min(76, max(48, (area.height - 60) / 3.2)), gap: CGFloat = 10
    let order = [7, 0, 5, 2, 1, 3]
    for (n, key) in main.sorted(by: { order.firstIndex(of: $0.index)! < order.firstIndex(of: $1.index)! }).enumerated() {
      let column = CGFloat(n / 2), row = CGFloat(n % 2)
      key.view.frame = CGRect(x: area.maxX - (column + 1) * size - column * gap, y: area.maxY - (row + 1) * size - row * gap, width: size, height: size)
      key.view.layer.cornerRadius = size / 2
    }
    let width = min(96, (area.width - CGFloat(max(0, rest.count - 1)) * 8) / CGFloat(max(1, rest.count)))
    var x = area.midX - (CGFloat(rest.count) * (width + 8) - 8) / 2
    for key in rest {
      key.view.frame = CGRect(x: x, y: area.minY, width: width, height: 38)
      key.view.layer.cornerRadius = 12
      x += width + 8
    }
    hints[0].frame = CGRect(x: area.minX, y: area.midY - 10, width: area.width * 0.36, height: 24)
    hints[1].frame = CGRect(x: area.minX + area.width * 0.37, y: area.midY - 10, width: area.width * 0.26, height: 24)
    hints[1].isHidden = !hasRight
  }

  override func touchesBegan(_ touches: Set<UITouch>, with event: UIEvent?) {
    for touch in touches {
      let p = touch.location(in: self)
      if let key = keys.first(where: { $0.view.frame.insetBy(dx: -6, dy: -6).contains(p) }) {
        held[touch] = key.index
        state.buttons[key.index] = 1
        key.view.alpha = 0.55
        tap.impactOccurred()
        continue
      }
      let axis = hasRight && p.x > bounds.width * 0.4 ? 2 : 0
      guard !sticks.values.contains(where: { $0.axis == axis }) else { continue }
      let ring = circle(110, UIColor(white: 1, alpha: 0.08), at: p), knob = circle(52, UIColor(white: 1, alpha: 0.35), at: p)
      sticks[touch] = Stick(center: p, axis: axis, ring: ring, knob: knob)
    }
    onChange?(state)
  }

  override func touchesMoved(_ touches: Set<UITouch>, with event: UIEvent?) {
    for touch in touches {
      guard let stick = sticks[touch] else { continue }
      let p = touch.location(in: self), reach: CGFloat = 55
      var dx = p.x - stick.center.x, dy = p.y - stick.center.y
      let length = hypot(dx, dy)
      if length > reach { dx *= reach / length; dy *= reach / length }
      stick.knob.center = CGPoint(x: stick.center.x + dx, y: stick.center.y + dy)
      state.axes[stick.axis] = Float(dx / reach)
      state.axes[stick.axis + 1] = Float(dy / reach)
    }
    onChange?(state)
  }

  override func touchesEnded(_ touches: Set<UITouch>, with event: UIEvent?) { end(touches) }
  override func touchesCancelled(_ touches: Set<UITouch>, with event: UIEvent?) { end(touches) }

  private func end(_ touches: Set<UITouch>) {
    for touch in touches {
      if let index = held.removeValue(forKey: touch), !held.values.contains(index) {
        state.buttons[index] = 0
        keys.first { $0.index == index }?.view.alpha = 1
      }
      if let stick = sticks.removeValue(forKey: touch) {
        state.axes[stick.axis] = 0
        state.axes[stick.axis + 1] = 0
        stick.ring.removeFromSuperview()
        stick.knob.removeFromSuperview()
      }
    }
    onChange?(state)
  }

  func releaseAll() {
    end(Set(held.keys).union(sticks.keys))
    onChange = nil
  }

  private func circle(_ size: CGFloat, _ color: UIColor, at p: CGPoint) -> UIView {
    let v = UIView(frame: CGRect(x: p.x - size / 2, y: p.y - size / 2, width: size, height: size))
    v.backgroundColor = color
    v.layer.cornerRadius = size / 2
    v.isUserInteractionEnabled = false
    insertSubview(v, at: 0)
    return v
  }
}
