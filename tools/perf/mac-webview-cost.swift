// What a page costs in a real WKWebView, the engine the Mac app shows it in: the memory of its
// web process, and how much of that is graphics. A see-through window holds one picture as large
// as itself (4 bytes per device pixel), and one more for each layer that covers it, whatever is
// drawn: this is where a second full-screen layer shows up. macOS only.
//   swift tools/perf/mac-webview-cost.swift [--size 1512x982] [--settle 8] [--detail] name=url [name=url ...]
// --detail adds the six largest kinds of memory of each page. --layers adds the boxes most likely
// to hold a layer of their own (fixed, moved, blurred, scrolling, a canvas...), largest first, with
// the picture each would hold at this size: a guess to start from, the totals above are the fact.
// The windows cannot be seen, take no mouse and no focus. Point it at a test copy of the server
// (tools/ci/engine-rig.mjs), never at the one in daily use: a page that opens can write settings.
import AppKit
import WebKit

var size = NSScreen.main?.frame.size ?? NSSize(width: 1512, height: 982)
var settle = 8.0
var detail = false
var layers = false
var pages: [(name: String, url: URL)] = []
var args = Array(CommandLine.arguments.dropFirst())
while !args.isEmpty {
  let arg = args.removeFirst()
  if arg == "--size", let v = args.first, let x = v.firstIndex(of: "x"), let w = Double(v[..<x]), let h = Double(v[v.index(after: x)...]) {
    size = NSSize(width: w, height: h); args.removeFirst()
  } else if arg == "--settle", let v = args.first, let s = Double(v) {
    settle = s; args.removeFirst()
  } else if arg == "--detail" {
    detail = true
  } else if arg == "--layers" {
    layers = true
  } else if let eq = arg.firstIndex(of: "="), let url = URL(string: String(arg[arg.index(after: eq)...])) {
    pages.append((String(arg[..<eq]), url))
  } else {
    FileHandle.standardError.write("not understood: \(arg)\n".data(using: .utf8)!); exit(2)
  }
}
if pages.isEmpty { FileHandle.standardError.write("give at least one name=url\n".data(using: .utf8)!); exit(2) }

let app = NSApplication.shared
app.setActivationPolicy(.accessory)

func open(_ url: URL) -> (NSWindow, WKWebView) {
  let win = NSWindow(contentRect: NSRect(origin: .zero, size: size), styleMask: [.borderless], backing: .buffered, defer: false)
  win.ignoresMouseEvents = true
  win.isReleasedWhenClosed = false
  win.isOpaque = false
  win.backgroundColor = .clear
  win.hasShadow = false
  win.alphaValue = 0
  let web = WKWebView(frame: NSRect(origin: .zero, size: size))
  web.setValue(false, forKey: "drawsBackground")
  win.contentView = web
  web.load(URLRequest(url: url))
  win.orderFrontRegardless()
  return (win, web)
}

/// The lines of `footprint` that matter: the whole process, its graphics, its page memory.
func cost(_ pid: Int32) -> String {
  let tool = Process()
  tool.executableURL = URL(fileURLWithPath: "/usr/bin/footprint")
  tool.arguments = ["-p", String(pid)]
  let out = Pipe()
  tool.standardOutput = out
  tool.standardError = Pipe()
  guard (try? tool.run()) != nil else { return "footprint did not start" }
  let text = String(data: out.fileHandleForReading.readDataToEndOfFile(), encoding: .utf8) ?? ""
  tool.waitUntilExit()
  var total = "?", page = "?"
  var graphicsMB = 0.0
  var large: [(mb: Double, row: String)] = []
  for line in text.split(separator: "\n") {
    let cols = line.split(separator: " ", omittingEmptySubsequences: true)
    guard cols.count >= 2 else { continue }
    if cols.count >= 8, cols[1] == "MB", let mb = Double(cols[0]), !line.hasSuffix("TOTAL") {
      large.append((mb, "\(cols[0]) MB \(cols[7...].joined(separator: " "))"))
    }
    if let at = cols.firstIndex(of: "Footprint:"), cols.count > at + 2 { total = "\(cols[at + 1]) \(cols[at + 2])" }
    if line.contains("(graphics)"), let n = Double(cols[0]) { graphicsMB += cols[1] == "MB" ? n : cols[1] == "KB" ? n / 1024 : cols[1] == "GB" ? n * 1024 : 0 }
    if line.hasSuffix("WebKit Malloc") { page = "\(cols[0]) \(cols[1])" }
  }
  let rows = detail ? large.sorted { $0.mb > $1.mb }.prefix(6).map { "\n    " + $0.row }.joined() : ""
  return "total \(total), graphics \(Int(graphicsMB.rounded())) MB, page memory \(page)\(rows)"
}

/// Run in the page: the boxes a browser usually gives a layer, with the picture each would hold.
let LAYER_GUESS = """
(() => {
  const dpr = devicePixelRatio, out = [];
  for (const el of document.querySelectorAll('*')) {
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden') continue;
    const why = [];
    if (cs.position === 'fixed') why.push('fixed');
    if (cs.willChange !== 'auto') why.push('will-change ' + cs.willChange);
    if (cs.transform !== 'none') why.push('transform');
    if ((cs.backdropFilter || cs.webkitBackdropFilter || 'none') !== 'none') why.push('backdrop');
    if (cs.filter !== 'none') why.push('filter');
    const scrolls = /(auto|scroll)/.test(cs.overflowX + cs.overflowY) && (el.scrollHeight > el.clientHeight + 1 || el.scrollWidth > el.clientWidth + 1);
    if (scrolls) why.push('scrolls');
    const tag = el.tagName.toLowerCase();
    if (tag === 'canvas' || tag === 'video' || tag === 'iframe') why.push(tag);
    if (el.getAnimations && el.getAnimations().length) why.push('animated');
    if (!why.length) continue;
    const r = el.getBoundingClientRect();
    const w = tag === 'canvas' ? el.width / dpr : scrolls ? el.scrollWidth : r.width;
    const h = tag === 'canvas' ? el.height / dpr : scrolls ? el.scrollHeight : r.height;
    const mb = w * h * dpr * dpr * 4 / 1048576;
    if (mb < 2) continue;
    const cls = typeof el.className === 'string' && el.className.trim() ? '.' + el.className.trim().split(/\\s+/).slice(0, 3).join('.') : '';
    out.push([mb, Math.round(w) + 'x' + Math.round(h) + '  ' + tag + (el.id ? '#' + el.id : '') + cls + '  [' + why.join(', ') + ']']);
  }
  out.sort((a, b) => b[0] - a[0]);
  return out.slice(0, 30).map((r) => '    ' + r[0].toFixed(0) + ' MB  ' + r[1]).join('\\n') + '\\n    ' + out.length + ' boxes, ' + out.reduce((a, r) => a + r[0], 0).toFixed(0) + ' MB if each held a picture';
})()
"""
let opened = pages.map { (name: $0.name, held: open($0.url)) }
DispatchQueue.main.asyncAfter(deadline: .now() + settle) {
  print("window \(Int(size.width))x\(Int(size.height)) at scale \(NSScreen.main?.backingScaleFactor ?? 1), after \(Int(settle)) s")
  var left = opened.count
  for page in opened {
    let pid = (page.held.1.value(forKey: "_webProcessIdentifier") as? NSNumber)?.int32Value ?? 0
    let line = "\(page.name): \(cost(pid))"
    guard layers else { print(line); continue }
    page.held.1.evaluateJavaScript(LAYER_GUESS) { found, _ in
      print(line + "\n" + ((found as? String) ?? "    the page gave no answer"))
      left -= 1
      if left == 0 { exit(0) }
    }
  }
  if !layers { exit(0) }
}
app.run()
