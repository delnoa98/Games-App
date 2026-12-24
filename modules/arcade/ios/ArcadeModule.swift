import ExpoModulesCore

public class ArcadeModule: Module {
  public func definition() -> ModuleDefinition {
    Name("Arcade")

    AsyncFunction("download") { (path: String, refresh: Bool) -> Bool in
      try await ArcadeStore.shared.download(path, refresh: refresh)
    }
    AsyncFunction("has") { (paths: [String]) -> [Bool] in
      paths.map { ArcadeStore.shared.has($0) }
    }
    AsyncFunction("readText") { (path: String) -> String? in
      ArcadeStore.shared.read(path).flatMap { String(data: $0, encoding: .utf8) }
    }
    AsyncFunction("login") { (password: String) -> Bool in
      try await ArcadeStore.shared.login(password)
    }
    Function("unlocked") { () -> Bool in
      ArcadeStore.shared.unlocked
    }
    AsyncFunction("sizeOnDisk") { () -> Double in
      ArcadeStore.shared.sizeOnDisk()
    }

    View(ArcadeView.self) {
      Events("onExit")
      Prop("path") { (view: ArcadeView, path: String) in view.path = path }
      Prop("script") { (view: ArcadeView, script: String) in view.script = script }
      Prop("patches") { (view: ArcadeView, patches: [[String]]) in view.patches = patches }
      OnViewDidUpdateProps { (view: ArcadeView) in view.start() }
    }
  }
}
