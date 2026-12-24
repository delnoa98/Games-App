import AVFoundation
import ExpoModulesCore
import WebKit

/// Shows one game. Pages come from ArcadeStore through the "arcade://games/" address, so they work with no signal
/// and all share one storage area for saves. A file that isn't on the phone yet is fetched once and kept.
final class ArcadeView: ExpoView, WKURLSchemeHandler, WKScriptMessageHandler, WKNavigationDelegate, WKUIDelegate {
  let onExit = EventDispatcher()
  let onSaves = EventDispatcher()
  let onRestored = EventDispatcher()
  let onPad = EventDispatcher()
  var path = ""
  var script = ""
  var startScript = ""
  /// Button names and what they do in this game. Empty means the game has no controller support, so no fold mode either.
  var controls: [[String]] = []
  var patches: [[String]] = []

  private var web: WKWebView?
  private let haptics = GameHaptics()
  private var tasks: [ObjectIdentifier: Task<Void, Never>] = [:]
  private var sockets: [Int: URLSessionWebSocketTask] = [:]
  private let pads = PadReader()
  private var foldPad: FoldPad?
  private var foldProbe: FoldProbe?
  private var fold: CGRect?
  private var soundWatchers: [NSObjectProtocol] = []

  func start() {
    guard web == nil, !path.isEmpty else { return }
    let config = WKWebViewConfiguration()
    config.setURLSchemeHandler(self, forURLScheme: "arcade")
    config.allowsInlineMediaPlayback = true
    config.mediaTypesRequiringUserActionForPlayback = []
    config.userContentController.add(WeakHandler(self), name: "arcade")
    config.userContentController.addUserScript(WKUserScript(source: Self.shim, injectionTime: .atDocumentStart, forMainFrameOnly: true))
    if !startScript.isEmpty {
      config.userContentController.addUserScript(WKUserScript(source: startScript, injectionTime: .atDocumentStart, forMainFrameOnly: true))
    }
    if !script.isEmpty {
      config.userContentController.addUserScript(WKUserScript(source: script, injectionTime: .atDocumentEnd, forMainFrameOnly: true))
    }
    let view = WKWebView(frame: bounds, configuration: config)
    view.navigationDelegate = self
    view.uiDelegate = self
    view.isOpaque = false
    view.backgroundColor = .black
    view.scrollView.backgroundColor = .black
    view.scrollView.contentInsetAdjustmentBehavior = .never
    view.scrollView.bounces = false
    view.allowsLinkPreview = false
    addSubview(view)
    web = view
    if let url = URL(string: "arcade://games/" + path) { view.load(URLRequest(url: url)) }
    watchSound()
    guard !controls.isEmpty else { return }
    pads.onChange = { [weak self] state in self?.sendPad(state) }
    pads.onConnect = { [weak self] on in
      self?.onPad(["connected": on])
      // iOS cuts a game's sound when a controller connects or leaves, sometimes a moment later, so restart it twice.
      for delay in [0.4, 2.0] { DispatchQueue.main.asyncAfter(deadline: .now() + delay) { self?.wakeSound(restart: true) } }
      self?.setNeedsLayout()
    }
    pads.start()
    let probe = FoldProbe { [weak self] rect in
      guard let self, self.fold != rect else { return }
      self.fold = rect
      UIView.animate(withDuration: 0.25) { self.setNeedsLayout(); self.layoutIfNeeded() }
    }
    foldProbe = probe
    probe.attach(to: self)
  }

  /// Half folded on a table, the game takes the upright half and the controls take the flat half.
  override func layoutSubviews() {
    super.layoutSubviews()
    foldProbe?.view.frame = bounds
    guard let fold, fold.width > fold.height, fold.minY > 120, bounds.height - fold.maxY > 120, !pads.connected else {
      web?.frame = bounds
      if let pad = foldPad {
        foldPad = nil
        pad.releaseAll()
        pad.removeFromSuperview()
        if !pads.connected { sendPad(nil) }
      }
      return
    }
    web?.frame = CGRect(x: 0, y: 0, width: bounds.width, height: fold.minY)
    let pad = foldPad ?? {
      let p = FoldPad(controls: controls)
      p.onChange = { [weak self] state in self?.sendPad(state) }
      addSubview(p)
      foldPad = p
      sendPad(PadState())
      return p
    }()
    pad.frame = CGRect(x: 0, y: fold.maxY, width: bounds.width, height: bounds.height - fold.maxY)
  }

  /// Games only turn their sound back on when the screen is touched, which may never happen with a controller.
  private func watchSound() {
    // The app's own share of the sound (vibration) must never push the game's sound aside.
    try? AVAudioSession.sharedInstance().setCategory(.playback, mode: .default, options: [.mixWithOthers])
    let center = NotificationCenter.default
    for name in [AVAudioSession.interruptionNotification, AVAudioSession.routeChangeNotification, UIApplication.didBecomeActiveNotification] {
      soundWatchers.append(center.addObserver(forName: name, object: nil, queue: .main) { [weak self] _ in
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.5) { self?.wakeSound(restart: false) }
      })
    }
  }

  private func wakeSound(restart: Bool) {
    web?.evaluateJavaScript("window.__sound&&__sound(\(restart));0", completionHandler: nil)
  }

  private func sendPad(_ state: PadState?) {
    var body: [String: Any] = ["connected": false]
    if let state { body = ["connected": true, "axes": state.axes.map(Double.init), "buttons": state.buttons.map(Double.init)] }
    web?.callAsyncJavaScript("window.__sound&&__sound(false);window.__padState&&__padState(s)", arguments: ["s": body], in: nil, in: .page)
  }

  override func didMoveToWindow() {
    super.didMoveToWindow()
    if window == nil {
      soundWatchers.forEach(NotificationCenter.default.removeObserver)
      soundWatchers.removeAll()
      pads.stop()
      foldProbe?.detach()
      sockets.values.forEach { $0.cancel(with: .goingAway, reason: nil) }
      sockets.removeAll()
      web?.loadHTMLString("", baseURL: nil) // stops the game's sound and loop
    }
  }

  // MARK: - Serving files

  func webView(_ webView: WKWebView, start task: WKURLSchemeTask) {
    let id = ObjectIdentifier(task)
    let request = task.request
    let method = request.httpMethod ?? "GET"
    tasks[id] = Task { @MainActor [weak self] in
      guard let self else { return }
      defer { self.tasks[id] = nil }
      do {
        guard let url = request.url else { throw URLError(.badURL) }
        // url.path drops a trailing slash, and "duo-arcade/" and "duo-arcade" are different things here.
        let place = url.path(percentEncoded: false)
        let path = String(url.path(percentEncoded: true).drop { $0 == "/" }) + (url.query(percentEncoded: true).map { "?\($0)" } ?? "")
        var data: Data
        var status = 200
        var type = Self.mime(url.path)
        if url.path.contains("/api/") {
          guard let remote = ArcadeStore.shared.remote(path) else { throw URLError(.badURL) }
          var live = URLRequest(url: remote)
          live.httpMethod = method
          live.httpBody = request.httpBody ?? request.httpBodyStream.map(Self.drain)
          live.setValue(request.value(forHTTPHeaderField: "Content-Type"), forHTTPHeaderField: "Content-Type")
          let (body, response) = try await ArcadeStore.shared.pass(live)
          data = body
          status = response.statusCode
          type = response.value(forHTTPHeaderField: "Content-Type") ?? type
        } else {
          if path == "__saves/" {
            data = Data("<!doctype html><title>Saves</title>".utf8)
          } else {
          if !ArcadeStore.shared.has(path) { _ = try await ArcadeStore.shared.download(path, refresh: false) }
          guard let saved = ArcadeStore.shared.read(path) else { throw URLError(.fileDoesNotExist) }
          data = saved
          if url.path.contains("fonts.googleapis.com") { type = "text/css; charset=utf-8" }
          data = self.adapt(data, path: place, type: type)
          }
        }
        guard self.tasks[id] != nil, !Task.isCancelled else { return }
        let headers = ["Content-Type": type, "Content-Length": String(data.count), "Access-Control-Allow-Origin": "*", "Cache-Control": "no-store"]
        guard let response = HTTPURLResponse(url: url, statusCode: status, httpVersion: "HTTP/1.1", headerFields: headers) else { throw URLError(.badServerResponse) }
        task.didReceive(response)
        task.didReceive(data)
        task.didFinish()
      } catch {
        guard self.tasks[id] != nil, !Task.isCancelled else { return }
        task.didFailWithError(error)
      }
    }
  }

  func webView(_ webView: WKWebView, stop task: WKURLSchemeTask) {
    let id = ObjectIdentifier(task)
    tasks[id]?.cancel()
    tasks[id] = nil
  }

  private func adapt(_ data: Data, path: String, type: String) -> Data {
    let page = type.hasPrefix("text/html"), css = type.hasPrefix("text/css")
    let mine = patches.filter { $0.count == 3 && path.hasSuffix($0[0]) }
    guard page || css || !mine.isEmpty, var text = String(data: data, encoding: .utf8) else { return data }
    if page || css {
      for host in ArcadeStore.hosts { text = text.replacingOccurrences(of: "https://\(host)/", with: "arcade://games/_ext/\(host)/") }
    }
    for p in mine { text = text.replacingOccurrences(of: p[1], with: p[2]) }
    return Data(text.utf8)
  }

  private static func drain(_ stream: InputStream) -> Data {
    stream.open()
    defer { stream.close() }
    var out = Data()
    var buffer = [UInt8](repeating: 0, count: 65536)
    while true {
      let n = stream.read(&buffer, maxLength: buffer.count)
      if n <= 0 { return out }
      out.append(contentsOf: buffer[0..<n])
    }
  }

  private static func mime(_ path: String) -> String {
    let types = [
      "js": "text/javascript; charset=utf-8", "mjs": "text/javascript; charset=utf-8", "css": "text/css; charset=utf-8",
      "json": "application/json", "glb": "model/gltf-binary", "mp3": "audio/mpeg", "wav": "audio/wav", "ogg": "audio/ogg",
      "webp": "image/webp", "png": "image/png", "jpg": "image/jpeg", "svg": "image/svg+xml", "woff2": "font/woff2",
      "hdr": "application/octet-stream", "wasm": "application/wasm", "html": "text/html; charset=utf-8",
    ]
    let ext = (path as NSString).pathExtension.lowercased()
    return ext.isEmpty ? "text/html; charset=utf-8" : types[ext] ?? "application/octet-stream"
  }

  // MARK: - Messages from the game

  func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
    guard message.frameInfo.securityOrigin.protocol == "arcade", let body = message.body as? [String: Any], let kind = body["t"] as? String else { return }
    switch kind {
    case "vibrate": haptics.play((body["p"] as? [NSNumber])?.map(\.doubleValue) ?? [])
    case "hap": haptics.play(named: body["n"] as? String ?? "")
    case "exit": onExit([:])
    case "saves": onSaves(["all": body["all"] as? Bool ?? false, "set": body["set"] as? [String: String] ?? [:], "gone": body["gone"] as? [String] ?? []])
    case "restored": onRestored(["ok": body["ok"] as? [String] ?? []])
    case "share":
      guard let text = body["url"] as? String, let url = URL(string: text), url.scheme == "https", let host = window?.rootViewController else { return }
      var top = host
      while let next = top.presentedViewController { top = next }
      let sheet = UIActivityViewController(activityItems: [url], applicationActivities: nil)
      sheet.popoverPresentationController?.sourceView = self
      sheet.popoverPresentationController?.sourceRect = CGRect(x: bounds.midX, y: bounds.midY, width: 1, height: 1)
      top.present(sheet, animated: true)
    case "ws-open": openSocket(body)
    case "ws-send":
      if let id = body["id"] as? Int, let data = body["data"] as? String { sockets[id]?.send(.string(data)) { _ in } }
    case "ws-close":
      if let id = body["id"] as? Int { sockets.removeValue(forKey: id)?.cancel(with: .normalClosure, reason: nil) }
    default: break
    }
  }

  /// Midnight Quarter's live races need its login cookie, which a page can't attach itself from inside the app.
  private func openSocket(_ body: [String: Any]) {
    guard let id = body["id"] as? Int, let query = body["query"] as? String,
      let url = URL(string: ArcadeStore.site.replacingOccurrences(of: "https", with: "wss") + "midnight-quarter/live?" + query),
      let cookie = ArcadeStore.shared.cookie
    else { return }
    var request = URLRequest(url: url)
    request.setValue(cookie, forHTTPHeaderField: "Cookie")
    let socket = URLSession.shared.webSocketTask(with: request)
    sockets[id] = socket
    socket.resume()
    socket.sendPing { [weak self] error in
      DispatchQueue.main.async { self?.tell(id, error == nil ? "open" : "close", nil) }
    }
    listen(id, socket)
  }

  private func listen(_ id: Int, _ socket: URLSessionWebSocketTask) {
    socket.receive { [weak self] result in
      DispatchQueue.main.async {
        guard let self, self.sockets[id] === socket else { return }
        switch result {
        case .success(.string(let text)):
          self.tell(id, "message", text)
          self.listen(id, socket)
        case .success: self.listen(id, socket)
        case .failure:
          self.sockets[id] = nil
          self.tell(id, "close", nil)
        }
      }
    }
  }

  private func tell(_ id: Int, _ event: String, _ data: String?) {
    web?.callAsyncJavaScript("window.__arcadeWS&&__arcadeWS(id,ev,data)", arguments: ["id": id, "ev": event, "data": data ?? NSNull()], in: nil, in: .page)
  }

  // MARK: - Staying inside the app

  func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction, decisionHandler: @escaping @MainActor (WKNavigationActionPolicy) -> Void) {
    guard let url = action.request.url, action.targetFrame?.isMainFrame ?? true else { return decisionHandler(.allow) }
    // A game's own "all games" link points at the site's front page; here that means back to the app's menu.
    if url.scheme == "arcade" && (url.path.isEmpty || url.path == "/" || url.path == "/index.html") {
      onExit([:])
      return decisionHandler(.cancel)
    }
    if url.scheme == "arcade" || url.scheme == "about" { return decisionHandler(.allow) }
    if action.navigationType == .linkActivated { UIApplication.shared.open(url) }
    decisionHandler(.cancel)
  }

  func webViewWebContentProcessDidTerminate(_ webView: WKWebView) { onExit(["crashed": true]) }

  func webView(_ webView: WKWebView, runJavaScriptAlertPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping @MainActor () -> Void) {
    ask(message, cancel: false) { _ in completionHandler() }
  }
  func webView(_ webView: WKWebView, runJavaScriptConfirmPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping @MainActor (Bool) -> Void) {
    ask(message, cancel: true, done: completionHandler)
  }
  private func ask(_ message: String, cancel: Bool, done: @escaping (Bool) -> Void) {
    guard var top = window?.rootViewController else { return done(false) }
    while let next = top.presentedViewController { top = next }
    let alert = UIAlertController(title: nil, message: message, preferredStyle: .alert)
    if cancel { alert.addAction(UIAlertAction(title: "Cancel", style: .cancel) { _ in done(false) }) }
    alert.addAction(UIAlertAction(title: "OK", style: .default) { _ in done(true) })
    top.present(alert, animated: true)
  }

  // MARK: - What the games find missing in an iPhone browser

  private static let shim = """
  (function(){
    var post=function(m){try{window.webkit.messageHandlers.arcade.postMessage(m)}catch(e){}};
    window.__arcade=post;
    if(location.pathname!=='/__saves/')(function(){
      var set={},gone={},timer=0,LS=null;try{LS=window.localStorage}catch(e){}if(!LS)return;
      var flush=function(){clearTimeout(timer);timer=0;var g=Object.keys(gone);if(!g.length&&!Object.keys(set).length)return;post({t:'saves',set:set,gone:g});set={};gone={}};
      var later=function(){if(!timer)timer=setTimeout(flush,700)};
      var P=Storage.prototype,si=P.setItem,ri=P.removeItem,cl=P.clear;
      P.setItem=function(k,v){si.call(this,k,v);if(this===LS){k=String(k);set[k]=String(v);delete gone[k];later()}};
      P.removeItem=function(k){ri.call(this,k);if(this===LS){k=String(k);gone[k]=1;delete set[k];later()}};
      P.clear=function(){if(this===LS)for(var i=0;i<LS.length;i++){gone[LS.key(i)]=1}cl.call(this);if(this===LS){set={};later()}};
      document.addEventListener('visibilitychange',flush);window.addEventListener('pagehide',flush);
      var all={};for(var i=0;i<LS.length;i++){var k=LS.key(i);all[k]=LS.getItem(k)}post({t:'saves',all:true,set:all,gone:[]});
    })();
    (function(){
      var Real=window.AudioContext||window.webkitAudioContext,all=[],at=0;if(!Real)return;
      try{navigator.audioSession.type='playback'}catch(e){}
      var P=Real.prototype,go=P.resume,stop=P.suspend;
      function wake(c){if(c.__off||c.state==='running'||c.state==='closed'||document.hidden)return;try{var p=go.call(c);if(p&&p.catch)p.catch(function(){})}catch(e){}}
      function Ctx(o){var c=o===undefined?new Real():new Real(o);all.push(c);
        c.resume=function(){c.__off=false;return go.call(c)};c.suspend=function(){c.__off=true;return stop.call(c)};
        c.addEventListener('statechange',function(){if(c.state!=='running')[250,1000,3000].forEach(function(t){setTimeout(function(){wake(c)},t)})});
        return c}
      Ctx.prototype=P;window.AudioContext=Ctx;if(window.webkitAudioContext)window.webkitAudioContext=Ctx;
      window.__sound=function(restart){var n=Date.now();if(!restart&&n-at<700)return;at=n;
        all.forEach(function(c){if(restart&&!c.__off&&c.state==='running'){try{stop.call(c).then(function(){wake(c)},function(){})}catch(e){}}else wake(c)})};
      document.addEventListener('visibilitychange',function(){if(!document.hidden)setTimeout(function(){all.forEach(wake)},300)});
    })();
    window.__hap=function(n){post({t:'hap',n:n})};
    Navigator.prototype.vibrate=function(p){post({t:'vibrate',p:(Array.isArray(p)?p:[p]).slice(0,40).map(Number)});return true};
    window.__MQ_LIVE_URL=function(room){var n='racer';try{n=S.player||n}catch(e){}return 'arcade-live:room='+encodeURIComponent(room)+'&name='+encodeURIComponent(n)};
    var Real=window.WebSocket,all={},next=1;
    function Live(q){var s=this;s.id=next++;s.readyState=0;all[s.id]=s;post({t:'ws-open',id:s.id,query:q})}
    Live.prototype.send=function(d){post({t:'ws-send',id:this.id,data:String(d)})};
    Live.prototype.close=function(){this.readyState=3;delete all[this.id];post({t:'ws-close',id:this.id})};
    Live.prototype.addEventListener=function(k,f){this['on'+k]=f};
    window.__arcadeWS=function(id,ev,data){var s=all[id];if(!s)return;
      if(ev==='open')s.readyState=1;if(ev==='close'){s.readyState=3;delete all[id]}
      var f=s['on'+ev];if(f)f.call(s,{type:ev,data:data})};
    window.WebSocket=function(u,p){u=String(u);return u.indexOf('arcade-live:')===0?new Live(u.slice(12)):p?new Real(u,p):new Real(u)};
    window.WebSocket.CONNECTING=0;window.WebSocket.OPEN=1;window.WebSocket.CLOSING=2;window.WebSocket.CLOSED=3;
    window.WebSocket.prototype=Real.prototype;
  })();
  """
}

/// WKUserContentController keeps its handler alive, which would keep every closed game in memory.
private final class WeakHandler: NSObject, WKScriptMessageHandler {
  weak var target: WKScriptMessageHandler?
  init(_ target: WKScriptMessageHandler) { self.target = target }
  func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
    target?.userContentController(controller, didReceive: message)
  }
}
