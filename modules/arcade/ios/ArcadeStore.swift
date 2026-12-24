import CryptoKit
import Foundation

/// Copies of the games kept on the phone. A path is what follows the site's address ("duo-arcade/").
/// Code the games load from other sites is kept under "_ext/<host>/...".
final class ArcadeStore {
  static let shared = ArcadeStore()
  static let site = "https://games.delnoa98.workers.dev/"
  static let hosts = ["cdnjs.cloudflare.com", "cdn.jsdelivr.net", "fonts.googleapis.com", "fonts.gstatic.com", "games-lab.delnoa98.workers.dev"]
  // Google Fonts picks the font format from the browser it thinks is asking.
  static let agent = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1"

  struct Failure: LocalizedError {
    let message: String
    var errorDescription: String? { message }
  }

  private let root: URL
  private let session: URLSession

  private init() {
    let base = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
    var dir = base.appendingPathComponent("arcade", isDirectory: true)
    try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
    var values = URLResourceValues()
    values.isExcludedFromBackup = true
    try? dir.setResourceValues(values)
    root = dir
    let config = URLSessionConfiguration.default
    config.httpCookieStorage = .shared
    config.requestCachePolicy = .reloadIgnoringLocalCacheData
    config.timeoutIntervalForRequest = 45
    session = URLSession(configuration: config)
  }

  private func split(_ path: String) -> (String, String?) {
    let parts = path.split(separator: "?", maxSplits: 1, omittingEmptySubsequences: false).map(String.init)
    return (parts[0].removingPercentEncoding ?? parts[0], parts.count > 1 ? parts[1] : nil)
  }

  private func file(_ path: String) -> URL? {
    var (name, query) = split(path)
    while name.hasPrefix("/") { name.removeFirst() }
    if name.isEmpty || name.hasSuffix("/") { name += "index.html" }
    if name.split(separator: "/").contains("..") { return nil }
    // The site's own ?v= numbers only bust caches. On other sites the query picks the content (which fonts).
    if name.hasPrefix("_ext/"), let query {
      let hash = SHA256.hash(data: Data(query.utf8)).prefix(8).map { String(format: "%02x", $0) }.joined()
      name += ".\(hash)"
    }
    return root.appendingPathComponent(name)
  }

  func remote(_ path: String) -> URL? {
    let clean = path.hasPrefix("/") ? String(path.dropFirst()) : path
    if clean.hasPrefix("_ext/") {
      let rest = String(clean.dropFirst(5))
      guard let host = rest.split(separator: "/").first.map(String.init), Self.hosts.contains(host) else { return nil }
      return URL(string: "https://" + rest)
    }
    return URL(string: Self.site + clean)
  }

  func has(_ path: String) -> Bool {
    file(path).map { FileManager.default.fileExists(atPath: $0.path) } ?? false
  }
  func read(_ path: String) -> Data? {
    file(path).flatMap { try? Data(contentsOf: $0) }
  }

  /// Returns true when the copy on the phone is new or changed.
  func download(_ path: String, refresh: Bool, from source: String? = nil) async throws -> Bool {
    if !refresh && has(path) { return false }
    if path.hasPrefix("midnight-quarter/") && !unlocked { throw Failure(message: "locked") }
    guard let url = remote(source ?? path), let target = file(path) else { throw Failure(message: "Bad address") }
    var request = URLRequest(url: url)
    request.setValue(Self.agent, forHTTPHeaderField: "User-Agent")
    let (data, response) = try await session.data(for: request)
    let status = (response as? HTTPURLResponse)?.statusCode ?? 0
    guard status == 200, !data.isEmpty else { throw Failure(message: "Error \(status) for \(path)") }
    // The locked page also answers 200, and must never be saved as the game.
    if path == "midnight-quarter/", data.count < 20000 { throw Failure(message: "locked") }
    if let old = read(path), old == data { return false }
    try FileManager.default.createDirectory(at: target.deletingLastPathComponent(), withIntermediateDirectories: true)
    try data.write(to: target, options: .atomic)
    return true
  }

  func pass(_ request: URLRequest) async throws -> (Data, HTTPURLResponse) {
    let (data, response) = try await session.data(for: request)
    guard let http = response as? HTTPURLResponse else { throw Failure(message: "No answer") }
    return (data, http)
  }

  func sizeOnDisk() -> Double {
    guard let all = FileManager.default.enumerator(at: root, includingPropertiesForKeys: [.fileSizeKey]) else { return 0 }
    var total = 0
    for case let url as URL in all { total += (try? url.resourceValues(forKeys: [.fileSizeKey]).fileSize) ?? 0 }
    return Double(total)
  }

  // MARK: - Midnight Quarter's password

  var cookie: String? {
    guard let url = URL(string: Self.site + "midnight-quarter/") else { return nil }
    return HTTPCookieStorage.shared.cookies(for: url)?.first { $0.name == "mq_auth" }.map { "mq_auth=\($0.value)" }
  }
  var unlocked: Bool { cookie != nil }

  func login(_ password: String) async throws -> Bool {
    guard let url = URL(string: Self.site + "midnight-quarter/login") else { return false }
    var request = URLRequest(url: url)
    request.httpMethod = "POST"
    request.setValue("application/x-www-form-urlencoded", forHTTPHeaderField: "Content-Type")
    var allowed = CharacterSet.alphanumerics
    allowed.insert(charactersIn: "-._~")
    request.httpBody = Data("p=\(password.addingPercentEncoding(withAllowedCharacters: allowed) ?? "")&r=%2Fmidnight-quarter%2F".utf8)
    _ = try await session.data(for: request)
    return unlocked
  }
}
