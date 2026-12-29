import AppKit
import ApplicationServices

struct Node: Encodable {
    let id: String
    let role: String
    let name: String
    let x: Double
    let y: Double
    let w: Double
    let h: Double
    let path: [Int]
    let ref: String
}

struct Snapshot: Encodable {
    let app: String
    let pid: Int32
    let windows: Int
    let visited: Int
    let ms: Int
    let candidates: [Node]
}

enum Delivery: String, Encodable {
    case verified = "delivered_verified"
    case unverified = "delivered_unverified"
    case notDelivered = "not_delivered"
}

enum Mechanism: String, Encodable {
    case semantic = "semantic_api"
    case physical = "physical_synthetic"
    case none = "none"
}

struct Outcome: Encodable {
    let ok: Bool
    let detail: String
    var code: String? = nil
    var delivery: Delivery = .unverified
    var mechanism: Mechanism = .semantic
    var retrySafe: Bool = false
    var box: [Double]? = nil
}

func refused(_ code: String, _ detail: String) -> Outcome {
    Outcome(ok: false, detail: detail, code: code, delivery: .notDelivered, mechanism: .none, retrySafe: true)
}

let interactiveRoles: Set<String> = [
    "AXButton", "AXLink", "AXTextField", "AXTextArea", "AXSearchField", "AXCheckBox", "AXRadioButton",
    "AXPopUpButton", "AXComboBox", "AXMenuItem", "AXMenuButton", "AXTab", "AXSlider", "AXIncrementor",
    "AXDisclosureTriangle", "AXSwitch", "AXMenuBarItem", "AXRow", "AXCell",
]

let namedOnlyRoles: Set<String> = ["AXImage", "AXGroup"]

func attribute<T>(_ element: AXUIElement, _ name: String) -> T? {
    var value: CFTypeRef?
    guard AXUIElementCopyAttributeValue(element, name as CFString, &value) == .success else { return nil }
    return value as? T
}

func frame(_ element: AXUIElement) -> CGRect? {
    guard let positionValue: AXValue = attribute(element, kAXPositionAttribute),
          let sizeValue: AXValue = attribute(element, kAXSizeAttribute) else { return nil }
    var origin = CGPoint.zero
    var size = CGSize.zero
    AXValueGetValue(positionValue, .cgPoint, &origin)
    AXValueGetValue(sizeValue, .cgSize, &size)
    return CGRect(origin: origin, size: size)
}

func descendantText(_ element: AXUIElement, depth: Int = 0) -> String {
    guard depth < 4 else { return "" }
    for child in children(element) {
        let role: String = attribute(child, kAXRoleAttribute) ?? ""
        if role == "AXStaticText" || role == "AXTextField", let value: String = attribute(child, kAXValueAttribute), !value.isEmpty { return value }
        let nested = descendantText(child, depth: depth + 1)
        if !nested.isEmpty { return nested }
    }
    return ""
}

func isSecure(_ element: AXUIElement) -> Bool {
    let role: String = attribute(element, kAXRoleAttribute) ?? ""
    if role == "AXSecureTextField" { return true }
    let subrole: String = attribute(element, kAXSubroleAttribute) ?? ""
    return subrole == "AXSecureTextField"
}

func label(_ element: AXUIElement) -> String {
    if isSecure(element) { return "Password field" }
    let role: String = attribute(element, kAXRoleAttribute) ?? ""
    if role == "AXRow" || role == "AXCell" {
        let text = descendantText(element)
        if !text.isEmpty { return text }
    }
    for key in [kAXTitleAttribute, kAXDescriptionAttribute, kAXHelpAttribute, kAXPlaceholderValueAttribute as String] {
        if let text: String = attribute(element, key), !text.isEmpty { return text }
    }
    if ["AXCheckBox", "AXSwitch", "AXPopUpButton", "AXSlider"].contains(role), let sibling = siblingText(element) { return sibling }
    if let value: String = attribute(element, kAXValueAttribute), !value.isEmpty, value.count < 80 { return value }
    return ""
}

func siblingText(_ element: AXUIElement) -> String? {
    if let titled: AXUIElement = attribute(element, kAXTitleUIElementAttribute), let text: String = attribute(titled, kAXValueAttribute), !text.isEmpty { return text }
    guard let parent: AXUIElement = attribute(element, kAXParentAttribute) else { return nil }
    for sibling in children(parent) {
        let role: String = attribute(sibling, kAXRoleAttribute) ?? ""
        if role == "AXStaticText", let text: String = attribute(sibling, kAXValueAttribute), !text.isEmpty { return text }
    }
    return nil
}

func fingerprint(role: String, name: String, box: CGRect) -> String {
    let text = "\(role)|\(name)|\(Int(box.minX.rounded()))|\(Int(box.minY.rounded()))|\(Int(box.width.rounded()))|\(Int(box.height.rounded()))"
    var hash: UInt64 = 0xcbf29ce484222325
    for byte in text.utf8 {
        hash ^= UInt64(byte)
        hash = hash &* 0x100000001b3
    }
    return String(hash, radix: 36)
}

func stableName(_ element: AXUIElement) -> String {
    for key in [kAXTitleAttribute, kAXDescriptionAttribute, kAXHelpAttribute, kAXPlaceholderValueAttribute as String, kAXIdentifierAttribute as String] {
        if let text: String = attribute(element, key), !text.isEmpty { return text }
    }
    return ""
}

func fingerprint(of element: AXUIElement) -> String? {
    guard let box = frame(element) else { return nil }
    return fingerprint(role: attribute(element, kAXRoleAttribute) ?? "", name: stableName(element), box: box)
}

func children(_ element: AXUIElement) -> [AXUIElement] {
    attribute(element, kAXChildrenAttribute) ?? []
}

func windowCount(_ app: NSRunningApplication) -> Int {
    let windows: [AXUIElement] = attribute(AXUIElementCreateApplication(app.processIdentifier), kAXWindowsAttribute) ?? []
    return app.isActive ? windows.count + 1000 : windows.count
}

func application(named name: String?) -> NSRunningApplication? {
    guard let name, name != "-" else { return NSWorkspace.shared.frontmostApplication }
    let running = NSWorkspace.shared.runningApplications
    if let pid = Int32(name), let byPid = running.first(where: { $0.processIdentifier == pid }) { return byPid }
    if let byBundle = running.first(where: { $0.bundleIdentifier == name }) { return byBundle }
    let exact = running.filter { $0.localizedName == name }
    let matches = exact.isEmpty ? running.filter { $0.localizedName?.caseInsensitiveCompare(name) == .orderedSame } : exact
    return matches.max { windowCount($0) < windowCount($1) }
}

func roots(of app: NSRunningApplication) -> [AXUIElement] {
    let root = AXUIElementCreateApplication(app.processIdentifier)
    var windows: [AXUIElement] = attribute(root, kAXWindowsAttribute) ?? []
    let appendUnique = { (candidate: AXUIElement?) in
        guard let candidate, !windows.contains(where: { CFEqual($0, candidate) }) else { return }
        windows.append(candidate)
    }
    let mainWindow: AXUIElement? = attribute(root, kAXMainWindowAttribute)
    let focusedWindow: AXUIElement? = attribute(root, kAXFocusedWindowAttribute)
    let focusedElement: AXUIElement? = attribute(root, kAXFocusedUIElementAttribute)
    let focusedOwner: AXUIElement? = focusedElement.flatMap { attribute($0, kAXWindowAttribute) }
    appendUnique(mainWindow)
    appendUnique(focusedWindow)
    appendUnique(focusedOwner)
    for child in children(root) {
        let role: String = attribute(child, kAXRoleAttribute) ?? ""
        if role == "AXWindow" { appendUnique(child) }
    }
    let menuBar: AXUIElement? = attribute(root, kAXMenuBarAttribute)
    return windows + (menuBar.map { [$0] } ?? [])
}

func insideCollection(path: [Int], element: AXUIElement) -> Bool {
    var current: AXUIElement? = attribute(element, kAXParentAttribute)
    var hops = 0
    while let node = current, hops < 4 {
        let role: String = attribute(node, kAXRoleAttribute) ?? ""
        if ["AXList", "AXOutline", "AXTable", "AXBrowser", "AXCollection", "AXScrollArea"].contains(role) { return true }
        current = attribute(node, kAXParentAttribute)
        hops += 1
    }
    return false
}

func snapshot(_ app: NSRunningApplication, onlyFront: Bool) -> Snapshot {
    let started = Date()
    var nodes: [Node] = []
    var visited = 0
    func walk(_ element: AXUIElement, path: [Int]) {
        visited += 1
        guard path.count < 40, visited < 20000 else { return }
        let role: String = attribute(element, kAXRoleAttribute) ?? ""
        let parentRole: String = (attribute(element, kAXParentAttribute) as AXUIElement?).flatMap { attribute($0, kAXRoleAttribute) } ?? ""
        let coveredByRow = role == "AXCell" && parentRole == "AXRow"
        let listed = !coveredByRow && (interactiveRoles.contains(role) || (namedOnlyRoles.contains(role) && insideCollection(path: path, element: element) && !label(element).isEmpty))
        if listed, let box = frame(element), box.width > 1, box.height > 1 {
            let name = label(element)
            nodes.append(Node(id: "e\(nodes.count + 1)", role: role, name: name, x: box.minX, y: box.minY, w: box.width, h: box.height, path: path, ref: fingerprint(role: role, name: stableName(element), box: box)))
        }
        for (index, child) in children(element).enumerated() { walk(child, path: path + [index]) }
    }
    let windows = roots(of: app)
    let front = frontWindowIndex(app)
    for (index, root) in windows.enumerated() where onlyFront == false || index == front || index == windows.count - 1 {
        walk(root, path: [index])
    }
    return Snapshot(app: app.localizedName ?? "?", pid: app.processIdentifier, windows: windows.count, visited: visited, ms: Int(Date().timeIntervalSince(started) * 1000), candidates: nodes)
}

struct ScreenText: Encodable {
    let app: String
    let lines: [String]
}

func screenText(_ app: NSRunningApplication) -> ScreenText {
    var lines: [String] = []
    var visited = 0
    let readable: Set<String> = ["AXStaticText", "AXTextField", "AXTextArea", "AXHeading", "AXCell", "AXValueIndicator"]
    func walk(_ element: AXUIElement, depth: Int) {
        visited += 1
        guard depth < 40, visited < 20000, lines.count < 400 else { return }
        let role: String = attribute(element, kAXRoleAttribute) ?? ""
        if readable.contains(role), !isSecure(element) {
            let value: String = (attribute(element, kAXValueAttribute) as String?) ?? (attribute(element, kAXTitleAttribute) as String?) ?? (attribute(element, kAXDescriptionAttribute) as String?) ?? ""
            let clean = value.replacingOccurrences(of: "\u{200E}", with: "").replacingOccurrences(of: "\u{200F}", with: "").trimmingCharacters(in: .whitespacesAndNewlines)
            if !clean.isEmpty, lines.last != clean { lines.append(String(clean.prefix(300))) }
        }
        for child in children(element) { walk(child, depth: depth + 1) }
    }
    let windows = roots(of: app)
    let front = frontWindowIndex(app) ?? 0
    if front < windows.count { walk(windows[front], depth: 0) }
    return ScreenText(app: app.localizedName ?? "?", lines: lines)
}

func resolve(_ app: NSRunningApplication, path: [Int]) -> AXUIElement? {
    guard let first = path.first else { return nil }
    let all = roots(of: app)
    guard first < all.count else { return nil }
    var element = all[first]
    for index in path.dropFirst() {
        let kids = children(element)
        guard index < kids.count else { return nil }
        element = kids[index]
    }
    return element
}

func showCursor(at point: CGPoint, label: String, click: Bool) {
    let path = ProcessInfo.processInfo.environment["HAND_CURSOR_SOCKET"] ?? "/tmp/hand-cursor.sock"
    guard FileManager.default.fileExists(atPath: path) else { return }
    let payload: [String: Any] = ["agent": agent, "x": point.x, "y": point.y, "label": label, "click": click]
    guard let data = try? JSONSerialization.data(withJSONObject: payload) else { return }
    let fd = socket(AF_UNIX, SOCK_DGRAM, 0)
    defer { close(fd) }
    var address = sockaddr_un()
    address.sun_family = sa_family_t(AF_UNIX)
    withUnsafeMutableBytes(of: &address.sun_path) { raw in
        path.utf8CString.withUnsafeBytes { raw.copyMemory(from: UnsafeRawBufferPointer(rebasing: $0.prefix(raw.count - 1))) }
    }
    _ = data.withUnsafeBytes { bytes in
        withUnsafePointer(to: &address) { $0.withMemoryRebound(to: sockaddr.self, capacity: 1) { sendto(fd, bytes.baseAddress, data.count, 0, $0, socklen_t(MemoryLayout<sockaddr_un>.size)) } }
    }
    usleep(UInt32(ProcessInfo.processInfo.environment["HAND_CURSOR_WAIT_MS"].flatMap { Int($0) } ?? 0) * 1000)
}

func showCursor(on element: AXUIElement, label: String) {
    guard let box = frame(element) else { return }
    let name: String = attribute(element, kAXTitleAttribute) ?? attribute(element, kAXDescriptionAttribute) ?? ""
    showCursor(at: CGPoint(x: box.midX, y: box.midY), label: name.isEmpty ? label : "\(label) \(name.prefix(28))", click: true)
}

func press(_ element: AXUIElement) -> Outcome {
    let result = AXUIElementPerformAction(element, kAXPressAction as CFString)
    if result == .actionUnsupported { return refused("ACTION_NOT_SUPPORTED", "the control has no AXPress action") }
    return Outcome(ok: result == .success, detail: "AXPress \(result.rawValue)", delivery: result == .success ? .unverified : .notDelivered, retrySafe: result != .success)
}

let handEventTag: Int64 = 0x48414E44_41580001
let mouseEventWindowUnderPointer = CGEventField(rawValue: 91)!
let mouseEventWindowThatCanHandle = CGEventField(rawValue: 92)!

func makeEventSource() -> CGEventSource? {
    let source = CGEventSource(stateID: .privateState)
    source?.userData = handEventTag
    source?.localEventsSuppressionInterval = 0
    return source
}

func tagEvent(_ event: CGEvent?) {
    event?.setIntegerValueField(.eventSourceUserData, value: handEventTag)
}

func windowID(pid: pid_t, at point: CGPoint) -> CGWindowID? {
    guard let info = CGWindowListCopyWindowInfo([.optionOnScreenOnly, .excludeDesktopElements], kCGNullWindowID) as? [[String: Any]] else { return nil }
    var fallback: CGWindowID?
    for row in info {
        guard (row[kCGWindowOwnerPID as String] as? pid_t) == pid,
              (row[kCGWindowLayer as String] as? Int) == 0,
              let wid = row[kCGWindowNumber as String] as? CGWindowID,
              let bounds = row[kCGWindowBounds as String] as? [String: CGFloat] else { continue }
        let rect = CGRect(x: bounds["X"] ?? 0, y: bounds["Y"] ?? 0, width: bounds["Width"] ?? 0, height: bounds["Height"] ?? 0)
        if rect.contains(point) { return wid }
        if fallback == nil { fallback = wid }
    }
    return fallback
}

/// Whether a click at this point would reach this app, according to the accessibility server.
/// When the server cannot say who is there, the app itself is asked. No clear answer counts as yes.
func reaches(_ pid: pid_t, at point: CGPoint) -> Bool {
    var element: AXUIElement?
    var owner: pid_t = 0
    if AXUIElementCopyElementAtPosition(AXUIElementCreateSystemWide(), Float(point.x), Float(point.y), &element) == .success,
       let element, AXUIElementGetPid(element, &owner) == .success { return owner == pid }
    return AXUIElementCopyElementAtPosition(AXUIElementCreateApplication(pid), Float(point.x), Float(point.y), &element) != .noValue
}

func offTargetOutcome(appName: String?, at point: CGPoint) -> Outcome? {
    guard let appName, appName != "-", let target = application(named: appName) else { return nil }
    guard let info = CGWindowListCopyWindowInfo([.optionOnScreenOnly, .excludeDesktopElements], kCGNullWindowID) as? [[String: Any]] else { return nil }
    let targetPid = target.processIdentifier
    let ownPid = getpid()
    for row in info {
        guard let bounds = row[kCGWindowBounds as String] as? [String: CGFloat] else { continue }
        if let alpha = (row[kCGWindowAlpha as String] as? NSNumber)?.doubleValue, alpha <= 0 { continue }
        let ownerPid = (row[kCGWindowOwnerPID as String] as? NSNumber)?.int32Value ?? -1
        if ownerPid == ownPid { continue }
        let rect = CGRect(x: bounds["X"] ?? 0, y: bounds["Y"] ?? 0, width: bounds["Width"] ?? 0, height: bounds["Height"] ?? 0)
        guard rect.contains(point) else { continue }
        if ownerPid == targetPid { return nil }
        let layer = (row[kCGWindowLayer as String] as? NSNumber)?.int32Value ?? 0
        // The drawn mouse pointer is a window too, always under the click.
        if layer >= CGWindowLevelForKey(.cursorWindow) { continue }
        // On macOS 26 the Dock keeps an invisible window over the whole screen. Clicks go
        // through it except on the Dock itself, so ask what is really at the point.
        if layer == CGWindowLevelForKey(.dockWindow), !reaches(ownerPid, at: point) { continue }
        return refused("OFF_TARGET_WINDOW", "point \(Int(point.x)),\(Int(point.y)) is covered by \(row[kCGWindowOwnerName as String] as? String ?? "another app")'s window instead of \(target.localizedName ?? appName)")
    }
    return refused("OFF_TARGET_WINDOW", "point \(Int(point.x)),\(Int(point.y)) is not on a visible window of \(target.localizedName ?? appName)")
}

func setValue(_ element: AXUIElement, _ text: String) -> Outcome {
    if isSecure(element) { return refused("POLICY_DENIED", "refusing to write into a secure password field") }
    AXUIElementSetAttributeValue(element, kAXFocusedAttribute as CFString, kCFBooleanTrue)
    let result = AXUIElementSetAttributeValue(element, kAXValueAttribute as CFString, text as CFString)
    let readBack: String = attribute(element, kAXValueAttribute) ?? ""
    let matches = result == .success && readBack == text
    return Outcome(ok: matches, detail: "AXValue \(result.rawValue), read back \(readBack == text ? "matches" : "differs")", code: matches ? nil : "NOT_VERIFIED", delivery: matches ? .verified : (result == .success ? .unverified : .notDelivered), retrySafe: true)
}

func clickAt(x: Double, y: Double, button: CGMouseButton = .left, count: Int = 1) -> Outcome {
    let point = CGPoint(x: x, y: y)
    let source = makeEventSource()
    let (down, up): (CGEventType, CGEventType) = button == .right ? (.rightMouseDown, .rightMouseUp) : (.leftMouseDown, .leftMouseUp)
    let move = CGEvent(mouseEventSource: source, mouseType: .mouseMoved, mouseCursorPosition: point, mouseButton: button)
    tagEvent(move)
    move?.post(tap: .cghidEventTap)
    usleep(30000)
    for click in 1...max(1, count) {
        for type in [down, up] {
            let event = CGEvent(mouseEventSource: source, mouseType: type, mouseCursorPosition: point, mouseButton: button)
            event?.setIntegerValueField(.mouseEventClickState, value: Int64(click))
            tagEvent(event)
            event?.post(tap: .cghidEventTap)
            usleep(30000)
        }
    }
    return Outcome(ok: true, detail: "clicked \(Int(x)),\(Int(y))", mechanism: .physical)
}

func bgClick(x: Double, y: Double, to app: NSRunningApplication, button: CGMouseButton = .left, count: Int = 1) -> Outcome {
    let point = CGPoint(x: x, y: y)
    let pid = app.processIdentifier
    guard let wid = windowID(pid: pid, at: point) else {
        return refused("NO_WINDOW", "no visible window found for \(app.localizedName ?? "?")")
    }
    let source = makeEventSource()
    let (down, up): (CGEventType, CGEventType) = button == .right ? (.rightMouseDown, .rightMouseUp) : (.leftMouseDown, .leftMouseUp)
    for click in 1...max(1, count) {
        for type in [down, up] {
            let event = CGEvent(mouseEventSource: source, mouseType: type, mouseCursorPosition: point, mouseButton: button)
            event?.setIntegerValueField(.mouseEventClickState, value: Int64(click))
            event?.setIntegerValueField(mouseEventWindowUnderPointer, value: Int64(wid))
            event?.setIntegerValueField(mouseEventWindowThatCanHandle, value: Int64(wid))
            tagEvent(event)
            event?.postToPid(pid)
            usleep(25000)
        }
    }
    return Outcome(ok: true, detail: "background clicked \(Int(x)),\(Int(y)) in \(app.localizedName ?? "?") (window \(wid))", mechanism: .semantic)
}

func moveTo(x: Double, y: Double) -> Outcome {
    let source = makeEventSource()
    let event = CGEvent(mouseEventSource: source, mouseType: .mouseMoved, mouseCursorPosition: CGPoint(x: x, y: y), mouseButton: .left)
    tagEvent(event)
    event?.post(tap: .cghidEventTap)
    return Outcome(ok: true, detail: "moved to \(Int(x)),\(Int(y))", mechanism: .physical)
}

func dragFrom(x: Double, y: Double, toX: Double, toY: Double) -> Outcome {
    let source = makeEventSource()
    let start = CGPoint(x: x, y: y), end = CGPoint(x: toX, y: toY)
    let move = CGEvent(mouseEventSource: source, mouseType: .mouseMoved, mouseCursorPosition: start, mouseButton: .left)
    tagEvent(move)
    move?.post(tap: .cghidEventTap)
    usleep(40000)
    let down = CGEvent(mouseEventSource: source, mouseType: .leftMouseDown, mouseCursorPosition: start, mouseButton: .left)
    tagEvent(down)
    down?.post(tap: .cghidEventTap)
    usleep(250000)
    for step in 1...24 {
        let t = Double(step) / 24
        let point = CGPoint(x: x + (toX - x) * t, y: y + (toY - y) * t)
        let drag = CGEvent(mouseEventSource: source, mouseType: .leftMouseDragged, mouseCursorPosition: point, mouseButton: .left)
        tagEvent(drag)
        drag?.post(tap: .cghidEventTap)
        usleep(25000)
    }
    usleep(300000)
    let up = CGEvent(mouseEventSource: source, mouseType: .leftMouseUp, mouseCursorPosition: end, mouseButton: .left)
    tagEvent(up)
    up?.post(tap: .cghidEventTap)
    return Outcome(ok: true, detail: "dragged to \(Int(toX)),\(Int(toY))", mechanism: .physical)
}

func scrollAt(x: Double, y: Double, dy: Int32, dx: Int32) -> Outcome {
    let source = makeEventSource()
    let move = CGEvent(mouseEventSource: source, mouseType: .mouseMoved, mouseCursorPosition: CGPoint(x: x, y: y), mouseButton: .left)
    tagEvent(move)
    move?.post(tap: .cghidEventTap)
    usleep(30000)
    let scroll = CGEvent(scrollWheelEvent2Source: source, units: .line, wheelCount: 2, wheel1: dy, wheel2: dx, wheel3: 0)
    tagEvent(scroll)
    scroll?.post(tap: .cghidEventTap)
    return Outcome(ok: true, detail: "scrolled \(dy),\(dx)", mechanism: .physical)
}

let keyCodes: [String: CGKeyCode] = [
    "return": 36, "enter": 36, "tab": 48, "escape": 53, "esc": 53, "space": 49, "down": 125, "up": 126, "left": 123, "right": 124,
    "delete": 51, "backspace": 51, "a": 0, "s": 1, "d": 2, "f": 3, "h": 4, "g": 5, "z": 6, "x": 7, "c": 8, "v": 9, "b": 11, "q": 12,
    "w": 13, "e": 14, "r": 15, "y": 16, "t": 17, "o": 31, "u": 32, "i": 34, "p": 35, "l": 37, "j": 38, "k": 40, "n": 45, "m": 46,
    ",": 43, ".": 47, "/": 44, "end": 119, "home": 115, "pageup": 116, "pagedown": 121, "forwarddelete": 117,
    "[": 33, "]": 30, "-": 27, "=": 24, ";": 41, "'": 39, "0": 29, "1": 18, "2": 19, "3": 20, "4": 21, "5": 23, "6": 22, "7": 26, "8": 28, "9": 25,
]

let modifierFlags: [String: CGEventFlags] = ["cmd": .maskCommand, "command": .maskCommand, "shift": .maskShift, "option": .maskAlternate, "alt": .maskAlternate, "ctrl": .maskControl, "control": .maskControl]

func bringToFront(_ app: NSRunningApplication) {
    guard NSWorkspace.shared.frontmostApplication?.processIdentifier != app.processIdentifier else { return }
    app.activate()
    if waitForFront(app, polls: 6) { return }
    let script = Process()
    script.executableURL = URL(fileURLWithPath: "/usr/bin/osascript")
    script.arguments = ["-e", "tell application \"System Events\" to set frontmost of (first process whose unix id is \(app.processIdentifier)) to true"]
    try? script.run()
    script.waitUntilExit()
    _ = waitForFront(app, polls: 20)
}

func waitForFront(_ app: NSRunningApplication, polls: Int) -> Bool {
    for _ in 0..<polls {
        if NSWorkspace.shared.frontmostApplication?.processIdentifier == app.processIdentifier { return true }
        usleep(25000)
    }
    return false
}

func semanticKey(_ chord: String, to app: NSRunningApplication) -> Outcome? {
    let key = chord.lowercased().trimmingCharacters(in: .whitespaces)
    let action: String
    switch key {
    case "return", "enter": action = kAXConfirmAction
    case "escape", "esc": action = kAXCancelAction
    default: return nil
    }
    let root = AXUIElementCreateApplication(app.processIdentifier)
    guard let focused: AXUIElement = attribute(root, kAXFocusedUIElementAttribute) else { return nil }
    var actionsRef: CFArray?
    guard AXUIElementCopyActionNames(focused, &actionsRef) == .success,
          let actions = actionsRef as? [String],
          actions.contains(action) else { return nil }
    let result = AXUIElementPerformAction(focused, action as CFString)
    guard result == .success else { return nil }
    return Outcome(ok: true, detail: "performed \(action) in \(app.localizedName ?? "?")", delivery: .unverified, mechanism: .semantic)
}

func pressKey(_ chord: String, to app: NSRunningApplication) -> Outcome {
    let parts = chord.split(separator: "+").map { String($0) }
    let name = parts.last ?? chord
    let flags = parts.dropLast().reduce(CGEventFlags()) { $0.union(modifierFlags[$1] ?? []) }
    guard let code = keyCodes[name] else { return Outcome(ok: false, detail: "unknown key \(name)") }
    guard NSWorkspace.shared.frontmostApplication?.processIdentifier == app.processIdentifier else {
        return Outcome(ok: false, detail: "refused: \(app.localizedName ?? "?") is not the frontmost app")
    }
    let source = makeEventSource()
    let down = CGEvent(keyboardEventSource: source, virtualKey: code, keyDown: true)
    let up = CGEvent(keyboardEventSource: source, virtualKey: code, keyDown: false)
    down?.flags = flags
    up?.flags = flags
    tagEvent(down)
    tagEvent(up)
    down?.post(tap: .cghidEventTap)
    usleep(20000)
    up?.post(tap: .cghidEventTap)
    return Outcome(ok: true, detail: "pressed \(chord) in \(app.localizedName ?? "?")")
}

func typeText(_ text: String, to app: NSRunningApplication) -> Outcome {
    guard NSWorkspace.shared.frontmostApplication?.processIdentifier == app.processIdentifier else {
        return Outcome(ok: false, detail: "refused: \(app.localizedName ?? "?") is not the frontmost app")
    }
    let pid = app.processIdentifier
    if ProcessInfo.processInfo.environment["HAND_KEYS_UNICODE_EVENTS"] == nil {
        return typeThroughSystemEvents(text, pid: pid, name: app.localizedName ?? "?")
    }
    let source = makeEventSource()
    let toSession = ProcessInfo.processInfo.environment["HAND_KEYS_TO_PID"] == nil
    for scalar in text.utf16 {
        guard NSWorkspace.shared.frontmostApplication?.processIdentifier == pid else {
            return Outcome(ok: false, detail: "refused mid-typing: \(app.localizedName ?? "?") stopped being the frontmost app")
        }
        var unit = scalar
        for down in [true, false] {
            let event = CGEvent(keyboardEventSource: source, virtualKey: 0, keyDown: down)
            event?.keyboardSetUnicodeString(stringLength: 1, unicodeString: &unit)
            tagEvent(event)
            if toSession { event?.post(tap: .cghidEventTap) } else { event?.postToPid(pid) }
            usleep(8000)
        }
    }
    return Outcome(ok: true, detail: "typed \(text.count) characters to \(toSession ? "the session, frontmost pid" : "pid") \(pid)")
}

enum TypedRun {
    case plain(String)
    case unicode(String)
    case newline
}

func typedRuns(_ text: String) -> [TypedRun] {
    var runs: [TypedRun] = []
    for character in text {
        if character == "\n" { runs.append(.newline); continue }
        let isPlain = character.unicodeScalars.allSatisfy { $0.value >= 0x20 && $0.value < 0x7F }
        switch (runs.last, isPlain) {
        case let (.plain(current)?, true): runs[runs.count - 1] = .plain(current + String(character))
        case let (.unicode(current)?, false): runs[runs.count - 1] = .unicode(current + String(character))
        case (_, true): runs.append(.plain(String(character)))
        case (_, false): runs.append(.unicode(String(character)))
        }
    }
    return runs
}

func typeThroughSystemEvents(_ text: String, pid: pid_t, name: String) -> Outcome {
    for run in typedRuns(text) {
        switch run {
        case let .plain(chunk):
            let quoted = chunk.replacingOccurrences(of: "\\", with: "\\\\").replacingOccurrences(of: "\"", with: "\\\"")
            let failure = runSystemEvents("keystroke \"\(quoted)\"")
            if let failure { return Outcome(ok: false, detail: failure) }
        case .newline:
            if let failure = runSystemEvents("key code 36") { return Outcome(ok: false, detail: failure) }
        case let .unicode(chunk):
            if let failure = pasteKeepingClipboard(chunk) { return Outcome(ok: false, detail: failure) }
        }
        guard NSWorkspace.shared.frontmostApplication?.processIdentifier == pid else {
            return Outcome(ok: false, detail: "refused mid-typing: \(name) stopped being the frontmost app")
        }
    }
    return Outcome(ok: true, detail: "typed \(text.count) characters through System Events into \(name) (pid \(pid))")
}

func pasteKeepingClipboard(_ text: String) -> String? {
    let board = NSPasteboard.general
    let saved = board.pasteboardItems?.compactMap { item -> [(NSPasteboard.PasteboardType, Data)]? in
        item.types.compactMap { type in item.data(forType: type).map { (type, $0) } }
    } ?? []
    board.clearContents()
    board.setString(text, forType: .string)
    let failure = runSystemEvents("keystroke \"v\" using command down")
    usleep(150000)
    board.clearContents()
    let restored = saved.map { pairs -> NSPasteboardItem in
        let item = NSPasteboardItem()
        for (type, data) in pairs { item.setData(data, forType: type) }
        return item
    }
    if !restored.isEmpty { board.writeObjects(restored) }
    return failure
}

func runSystemEvents(_ statement: String) -> String? {
    let script = Process()
    script.executableURL = URL(fileURLWithPath: "/usr/bin/osascript")
    script.arguments = ["-e", "tell application \"System Events\" to \(statement)"]
    let errors = Pipe()
    script.standardError = errors
    do { try script.run() } catch { return "could not start System Events typing: \(error)" }
    script.waitUntilExit()
    guard script.terminationStatus == 0 else {
        let message = String(data: errors.fileHandleForReading.readDataToEndOfFile(), encoding: .utf8) ?? ""
        return "System Events typing failed: \(message.trimmingCharacters(in: .whitespacesAndNewlines))"
    }
    return nil
}

func focus(_ element: AXUIElement) -> Outcome {
    let result = AXUIElementSetAttributeValue(element, kAXFocusedAttribute as CFString, kCFBooleanTrue)
    usleep(100000)
    let length = (attribute(element, kAXValueAttribute) as String?)?.utf16.count ?? 0
    var everything = CFRange(location: 0, length: length)
    let selected = AXValueCreate(.cfRange, &everything).map { AXUIElementSetAttributeValue(element, kAXSelectedTextRangeAttribute as CFString, $0) }
    return Outcome(ok: result == .success, detail: "AXFocused \(result.rawValue), selected \(length) chars \(selected?.rawValue ?? -1)")
}

func frontWindowIndex(_ app: NSRunningApplication) -> Int? {
    let root = AXUIElementCreateApplication(app.processIdentifier)
    let windows: [AXUIElement] = attribute(root, kAXWindowsAttribute) ?? []
    guard let focused: AXUIElement = attribute(root, kAXFocusedWindowAttribute) else { return windows.isEmpty ? nil : 0 }
    if let exact = windows.firstIndex(where: { CFEqual($0, focused) }) { return exact }
    let owner: AXUIElement? = attribute(focused, kAXParentAttribute)
    if let owner, let parent = windows.firstIndex(where: { CFEqual($0, owner) }) { return parent }
    return windows.isEmpty ? nil : 0
}

func confirm(_ element: AXUIElement) -> Outcome {
    let result = AXUIElementPerformAction(element, kAXConfirmAction as CFString)
    return Outcome(ok: result == .success, detail: "AXConfirm \(result.rawValue)")
}


func selectRange(_ element: AXUIElement, location: Int, length: Int) -> Bool {
    var range = CFRange(location: location, length: length)
    guard let value = AXValueCreate(.cfRange, &range) else { return false }
    return AXUIElementSetAttributeValue(element, kAXSelectedTextRangeAttribute as CFString, value) == .success
}

func selectedRange(_ element: AXUIElement) -> CFRange? {
    guard let value: AXValue = attribute(element, kAXSelectedTextRangeAttribute) else { return nil }
    var range = CFRange(location: 0, length: 0)
    return AXValueGetValue(value, .cfRange, &range) ? range : nil
}

struct TextEdit: Encodable {
    let ok: Bool
    let detail: String
    let code: String?
    let before: String
    let after: String
    let at: Int
}

func insertAfter(_ element: AXUIElement, anchor: String, text: String, app: NSRunningApplication) -> TextEdit {
    if isSecure(element) {
        return TextEdit(ok: false, detail: "refusing to edit a secure password field", code: "POLICY_DENIED", before: "", after: "", at: -1)
    }
    let before: String = attribute(element, kAXValueAttribute) ?? ""
    let whole = before as NSString
    let found = whole.range(of: anchor)
    guard found.location != NSNotFound else {
        return TextEdit(ok: false, detail: "\"\(anchor)\" is not in the field", code: "ANCHOR_NOT_FOUND", before: before, after: before, at: -1)
    }
    if whole.range(of: anchor, options: [], range: NSRange(location: found.location + 1, length: whole.length - found.location - 1)).location != NSNotFound {
        return TextEdit(ok: false, detail: "\"\(anchor)\" appears more than once; give more of the line", code: "ANCHOR_AMBIGUOUS", before: before, after: before, at: -1)
    }
    let lineEnd = whole.lineRange(for: NSRange(location: found.location, length: 0))
    let contentsEnd: Int = {
        var end = 0
        whole.getLineStart(nil, end: nil, contentsEnd: &end, for: lineEnd)
        return end
    }()
    let at = max(found.location + found.length, contentsEnd)
    AXUIElementSetAttributeValue(element, kAXFocusedAttribute as CFString, kCFBooleanTrue)
    usleep(80000)
    guard selectRange(element, location: at, length: 0) else {
        return TextEdit(ok: false, detail: "this field does not let hand place the cursor", code: "NO_CARET", before: before, after: before, at: at)
    }
    let written = AXUIElementSetAttributeValue(element, kAXSelectedTextAttribute as CFString, text as CFString)
    usleep(120000)
    var after: String = attribute(element, kAXValueAttribute) ?? ""
    let expected = whole.replacingCharacters(in: NSRange(location: at, length: 0), with: text)
    if after != expected, headed {
        if written == .success, after != before { return TextEdit(ok: false, detail: "wrote text but the field is not what was expected", code: "EDIT_MISMATCH", before: before, after: after, at: at) }
        bringToFront(app)
        AXUIElementSetAttributeValue(element, kAXFocusedAttribute as CFString, kCFBooleanTrue)
        _ = selectRange(element, location: at, length: 0)
        usleep(80000)
        let current = selectedRange(element)
        guard let current, current.location == at, current.length == 0 else {
            return TextEdit(ok: false, detail: "could not confirm the cursor position before typing", code: "NO_CARET", before: before, after: after, at: at)
        }
        _ = typeText(text, to: app)
        usleep(200000)
        after = attribute(element, kAXValueAttribute) ?? ""
    }
    let ok = after == expected
    return TextEdit(ok: ok, detail: ok ? "inserted \(text.count) characters after \"\(anchor)\"; the rest of the field is unchanged" : "the field changed in an unexpected way", code: ok ? nil : "EDIT_MISMATCH", before: before, after: after, at: at)
}

func selectText(_ element: AXUIElement, from first: String, through last: String) -> TextEdit {
    if isSecure(element) {
        return TextEdit(ok: false, detail: "refusing to read or select a secure password field", code: "POLICY_DENIED", before: "", after: "", at: -1)
    }
    let value: String = attribute(element, kAXValueAttribute) ?? ""
    let whole = value as NSString
    let start = whole.range(of: first)
    guard start.location != NSNotFound else { return TextEdit(ok: false, detail: "\"\(first)\" is not in the field", code: "ANCHOR_NOT_FOUND", before: value, after: value, at: -1) }
    let tail = NSRange(location: start.location, length: whole.length - start.location)
    let end = last.isEmpty ? start : whole.range(of: last, options: [], range: tail)
    guard end.location != NSNotFound else { return TextEdit(ok: false, detail: "\"\(last)\" is not after \"\(first)\"", code: "ANCHOR_NOT_FOUND", before: value, after: value, at: -1) }
    let length = end.location + end.length - start.location
    AXUIElementSetAttributeValue(element, kAXFocusedAttribute as CFString, kCFBooleanTrue)
    usleep(80000)
    guard selectRange(element, location: start.location, length: length), let now = selectedRange(element), now.location == start.location, now.length == length else {
        return TextEdit(ok: false, detail: "could not select the text", code: "NO_CARET", before: value, after: value, at: start.location)
    }
    return TextEdit(ok: true, detail: "selected \(length) characters from \"\(first)\"\(last.isEmpty ? "" : " through \"\(last)\"")", code: nil, before: value, after: value, at: start.location)
}

struct ElementState: Encodable {
    let role: String
    let name: String
    let value: String?
    let checked: Bool?
    let enabled: Bool?
    let focused: Bool?
    let selected: Bool?
}

func state(of element: AXUIElement) -> ElementState {
    let role: String = attribute(element, kAXRoleAttribute) ?? ""
    if isSecure(element) {
        return ElementState(
            role: role,
            name: "Password field",
            value: nil,
            checked: nil,
            enabled: attribute(element, kAXEnabledAttribute),
            focused: attribute(element, kAXFocusedAttribute),
            selected: attribute(element, kAXSelectedAttribute)
        )
    }
    let raw: CFTypeRef? = attribute(element, kAXValueAttribute)
    let number = raw.flatMap { $0 as? NSNumber }
    let text = raw.flatMap { $0 as? String }
    let toggles = ["AXCheckBox", "AXSwitch", "AXRadioButton", "AXToggle"].contains(role)
    return ElementState(
        role: role,
        name: label(element),
        value: text ?? number?.stringValue,
        checked: toggles ? number.map { $0.intValue == 1 } : nil,
        enabled: attribute(element, kAXEnabledAttribute),
        focused: attribute(element, kAXFocusedAttribute),
        selected: attribute(element, kAXSelectedAttribute)
    )
}

func setChecked(_ element: AXUIElement, to wanted: Bool) -> Outcome {
    let now = state(of: element)
    guard let checked = now.checked else { return refused("NOT_A_TOGGLE", "\(now.role) \"\(now.name)\" has no on/off state") }
    if checked == wanted { return Outcome(ok: true, detail: "already \(wanted ? "on" : "off"); did nothing", delivery: .verified, retrySafe: true) }
    let pressed = AXUIElementPerformAction(element, kAXPressAction as CFString)
    for _ in 0..<20 {
        usleep(50000)
        if state(of: element).checked == wanted { return Outcome(ok: true, detail: "turned \(wanted ? "on" : "off"); read back \(wanted ? "on" : "off")", delivery: .verified, retrySafe: true) }
    }
    return Outcome(ok: false, detail: "pressed (AXPress \(pressed.rawValue)) but it still reads \(checked ? "on" : "off")", code: "NOT_VERIFIED", delivery: .unverified, retrySafe: true)
}

struct TextLine: Encodable {
    let index: Int
    let text: String
    let location: Int
    let length: Int
    let checklist: Bool
    let checked: Bool?
}

func attributedText(_ element: AXUIElement) -> NSAttributedString? {
    let count: Int = attribute(element, kAXNumberOfCharactersAttribute) ?? ((attribute(element, kAXValueAttribute) as String?)?.utf16.count ?? 0)
    var range = CFRange(location: 0, length: count)
    guard let value = AXValueCreate(.cfRange, &range) else { return nil }
    var out: CFTypeRef?
    guard AXUIElementCopyParameterizedAttributeValue(element, kAXAttributedStringForRangeParameterizedAttribute as CFString, value, &out) == .success else { return nil }
    return out as? NSAttributedString
}

func listPrefix(_ text: NSAttributedString, at location: Int) -> String {
    guard location < text.length else { return "" }
    let raw = text.attribute(NSAttributedString.Key("AXListItemPrefix"), at: location, effectiveRange: nil)
    if let attributed = raw as? NSAttributedString { return attributed.string.lowercased() }
    return (raw as? String)?.lowercased() ?? ""
}

func textLines(_ element: AXUIElement) -> [TextLine] {
    let value: String = attribute(element, kAXValueAttribute) ?? ""
    let attributed = attributedText(element)
    let whole = value as NSString
    var lines: [TextLine] = []
    whole.enumerateSubstrings(in: NSRange(location: 0, length: whole.length), options: [.byParagraphs]) { line, range, _, _ in
        let prefix = attributed.map { listPrefix($0, at: range.location) } ?? ""
        let checklist = prefix.contains("checklist")
        let checked: Bool? = checklist ? !prefix.contains("incomplete") : nil
        lines.append(TextLine(index: lines.count, text: line ?? "", location: range.location, length: range.length, checklist: checklist, checked: checked))
    }
    return lines
}

func lineMatching(_ element: AXUIElement, _ anchor: String) -> (TextLine?, String?) {
    let matches = textLines(element).filter { $0.text.contains(anchor) }
    if matches.isEmpty { return (nil, "ANCHOR_NOT_FOUND") }
    if matches.count > 1 { return (nil, "ANCHOR_AMBIGUOUS") }
    return (matches[0], nil)
}

struct TickResult: Encodable {
    let ok: Bool
    let detail: String
    let code: String?
    let line: TextLine?
}

func tickLine(_ app: NSRunningApplication, _ element: AXUIElement, anchor: String, wanted: Bool) -> TickResult {
    let (found, problem) = lineMatching(element, anchor)
    guard let line = found else { return TickResult(ok: false, detail: problem == "ANCHOR_AMBIGUOUS" ? "more than one line has \"\(anchor)\"" : "no line has \"\(anchor)\"", code: problem, line: nil) }
    guard line.checklist else { return TickResult(ok: false, detail: "the line \"\(line.text)\" is not a checklist item", code: "NOT_CHECKLIST", line: line) }
    if line.checked == wanted { return TickResult(ok: true, detail: "\"\(line.text)\" is already \(wanted ? "ticked" : "unticked"); did nothing", code: nil, line: line) }
    bringToFront(app)
    AXUIElementSetAttributeValue(element, kAXFocusedAttribute as CFString, kCFBooleanTrue)
    usleep(80000)
    for _ in 0..<3 {
        guard selectRange(element, location: line.location + line.length, length: 0) else { return TickResult(ok: false, detail: "could not put the cursor on that line", code: "NO_CARET", line: line) }
        usleep(250000)
        let (item, missing) = menuItem(app, path: ["Format", wanted ? "Mark as Checked" : "Mark as Unchecked"])
        guard let item else { return TickResult(ok: false, detail: missing, code: "MENU_NOT_FOUND", line: line) }
        AXUIElementPerformAction(item, kAXPressAction as CFString)
        for _ in 0..<8 {
            usleep(100000)
            if let now = lineMatching(element, anchor).0, now.checked == wanted {
                return TickResult(ok: true, detail: "\(wanted ? "ticked" : "unticked") \"\(now.text)\"; read back \(wanted ? "ticked" : "unticked")", code: nil, line: now)
            }
        }
    }
    let after = lineMatching(element, anchor).0
    return TickResult(ok: false, detail: "chose the menu item but the line still reads \(after?.checked == true ? "ticked" : "unticked")", code: "NOT_CHANGED", line: after)
}

func menuTitle(_ app: NSRunningApplication, _ title: String) -> AXUIElement? {
    let root = AXUIElementCreateApplication(app.processIdentifier)
    guard let bar: AXUIElement = attribute(root, kAXMenuBarAttribute) else { return nil }
    return children(bar).first { ((attribute($0, kAXTitleAttribute) as String?) ?? "").lowercased() == title.lowercased() }
}

func menuTitleBox(_ app: NSRunningApplication, _ title: String) -> CGRect? {
    if let box = menuTitle(app, title).flatMap(frame), box.width > 0 { return box }
    let root = AXUIElementCreateApplication(app.processIdentifier)
    guard let bar: AXUIElement = attribute(root, kAXMenuBarAttribute) else { return nil }
    let titles = children(bar).map { (attribute($0, kAXTitleAttribute) as String?) ?? "" }
    guard let index = titles.firstIndex(where: { $0.lowercased() == title.lowercased() }) else { return nil }
    let font = NSFont.menuBarFont(ofSize: 0)
    let widths = titles.map { ($0 as NSString).size(withAttributes: [.font: index == 1 ? NSFont.boldSystemFont(ofSize: font.pointSize) : font]).width + 20 }
    let x = 44 + widths.dropFirst().prefix(index - 1).reduce(0, +)
    return CGRect(x: x, y: 0, width: widths[index], height: NSStatusBar.system.thickness)
}

func menuItem(_ app: NSRunningApplication, path: [String]) -> (AXUIElement?, String) {
    let root = AXUIElementCreateApplication(app.processIdentifier)
    guard let bar: AXUIElement = attribute(root, kAXMenuBarAttribute) else { return (nil, "no menu bar") }
    var level = bar
    for (depth, wanted) in path.enumerated() {
        let options = children(level).flatMap { child -> [AXUIElement] in
            let role: String = attribute(child, kAXRoleAttribute) ?? ""
            return role == "AXMenu" ? children(child) : [child]
        }
        let titles = options.map { (attribute($0, kAXTitleAttribute) as String?) ?? "" }
        let normalise = { (text: String) in text.replacingOccurrences(of: "…", with: "...").trimmingCharacters(in: .whitespaces).lowercased() }
        guard let index = titles.firstIndex(where: { normalise($0) == normalise(wanted) }) else {
            let known = titles.filter { !$0.isEmpty }.prefix(30).joined(separator: ", ")
            return (nil, "no \"\(wanted)\" in \(depth == 0 ? "the menu bar" : path[depth - 1]); it has: \(known)")
        }
        level = options[index]
        if depth < path.count - 1 {
            let submenu = children(level).first { (attribute($0, kAXRoleAttribute) as String?) == "AXMenu" }
            if submenu == nil || children(submenu!).isEmpty {
                AXUIElementPerformAction(level, kAXPressAction as CFString)
                usleep(150000)
            }
        }
    }
    return (level, "")
}

func elementAt(x: Double, y: Double, in app: NSRunningApplication) -> AXUIElement? {
    let root = AXUIElementCreateApplication(app.processIdentifier)
    var hit: AXUIElement?
    guard AXUIElementCopyElementAtPosition(root, Float(x), Float(y), &hit) == .success else { return nil }
    return hit
}

func emit<T: Encodable>(_ value: T) {
    let encoder = JSONEncoder()
    encoder.outputFormatting = [.sortedKeys]
    FileHandle.standardOutput.write(try! encoder.encode(value))
}

func fail(_ message: String, code: Int32) -> Never {
    FileHandle.standardError.write("\(message)\n".data(using: .utf8)!)
    exit(code)
}

if CommandLine.arguments.dropFirst().first == "permissions" {
    let report = ["accessibility": AXIsProcessTrusted(), "screenRecording": CGPreflightScreenCaptureAccess()]
    FileHandle.standardOutput.write(try! JSONEncoder().encode(report))
    exit(0)
}

guard AXIsProcessTrusted() else {
    fail("Accessibility permission is not granted. Open System Settings > Privacy & Security > Accessibility and turn on the app that runs hand (your terminal or agent app). Run `hand doctor` to check.", code: 2)
}

let rawArgs = Array(CommandLine.arguments.dropFirst())
let headed = rawArgs.contains("--headed")
let expectedRef: String? = rawArgs.firstIndex(of: "--ref").flatMap { rawArgs.indices.contains($0 + 1) ? rawArgs[$0 + 1] : nil }
let targetAppFlag: String? = rawArgs.firstIndex(of: "--target-app").flatMap { rawArgs.indices.contains($0 + 1) ? rawArgs[$0 + 1] : nil }
let agent: String = rawArgs.firstIndex(of: "--agent").flatMap { rawArgs.indices.contains($0 + 1) ? rawArgs[$0 + 1] : nil } ?? "default"
var args: [String] = []
var skip = false
for (index, value) in rawArgs.enumerated() {
    if skip { skip = false; continue }
    if value == "--ref" || value == "--agent" || value == "--target-app" { skip = true; continue }
    if value == "--headed" || (value == "--all-windows" && index > 0) { if value == "--all-windows" { args.append(value) }; continue }
    args.append(value)
}
guard let command = args.first else { fail("usage: ax snapshot|press|set|value|focus|type|key|click|activate|apps ...", code: 64) }
let parsePath = { (text: String) in text.split(separator: ".").compactMap { Int($0) } }

final class InteractionLease {
    private let descriptor: Int32
    let waitedMs: Int
    init?(agent: String, timeout: TimeInterval = 10) {
        let directory = FileManager.default.homeDirectoryForCurrentUser.appendingPathComponent(".hand")
        try? FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
        let path = directory.appendingPathComponent("interaction.lock").path
        descriptor = open(path, O_CREAT | O_RDWR, 0o600)
        guard descriptor >= 0 else { return nil }
        let started = Date()
        while flock(descriptor, LOCK_EX | LOCK_NB) != 0 {
            if Date().timeIntervalSince(started) > timeout { close(descriptor); return nil }
            usleep(20000)
        }
        waitedMs = Int(Date().timeIntervalSince(started) * 1000)
        let holder = "\(agent) \(getpid())\n"
        ftruncate(descriptor, 0)
        _ = holder.withCString { write(descriptor, $0, strlen($0)) }
    }
    deinit {
        flock(descriptor, LOCK_UN)
        close(descriptor)
    }
}

struct Envelope: Encodable {
    let ok: Bool
    let detail: String
    let code: String?
    let delivery: Delivery
    let mechanism: Mechanism
    let retrySafe: Bool
    let agent: String
    let leaseWaitMs: Int?
    let after: String?
    let box: [Double]?
}

func finish(_ outcome: Outcome, lease: InteractionLease?, after element: AXUIElement? = nil) -> Never {
    let after = element.flatMap { isSecure($0) ? nil : (attribute($0, kAXValueAttribute) as String?) }
    emit(Envelope(ok: outcome.ok, detail: outcome.detail, code: outcome.code, delivery: outcome.delivery, mechanism: outcome.mechanism, retrySafe: outcome.retrySafe, agent: agent, leaseWaitMs: lease?.waitedMs, after: after, box: outcome.box))
    exit(outcome.ok ? 0 : 1)
}

func target(_ app: NSRunningApplication, _ pathText: String) -> AXUIElement {
    guard let element = resolve(app, path: parsePath(pathText)) else {
        finish(refused("STALE_REF", "no element at \(pathText) any more; take a new snapshot"), lease: nil)
    }
    if let expectedRef, fingerprint(of: element) != expectedRef {
        finish(refused("STALE_REF", "the element at \(pathText) is not the one in the snapshot (role, name or box changed); take a new snapshot"), lease: nil)
    }
    return element
}

func needsHeaded(_ what: String) {
    if !headed { finish(refused("POLICY_DENIED", "\(what) uses physical input (keystrokes or the mouse) and is off unless --headed is passed (HAND_HEADED=1 for the MCP server)"), lease: nil) }
}

func acting() -> InteractionLease {
    guard let lease = InteractionLease(agent: agent) else {
        finish(refused("LEASE_TIMEOUT", "another agent held the interaction lease for more than 10 s"), lease: nil)
    }
    return lease
}

func app(_ index: Int, usage: String) -> NSRunningApplication {
    guard args.count > index, let found = application(named: args[index]) else { fail(usage, code: 64) }
    return found
}

switch command {
case "apps":
    emit(NSWorkspace.shared.runningApplications.filter { $0.activationPolicy == .regular }.compactMap { running -> String? in
        guard let name = running.localizedName else { return nil }
        let windows: [AXUIElement] = attribute(AXUIElementCreateApplication(running.processIdentifier), kAXWindowsAttribute) ?? []
        let titles = windows.compactMap { attribute($0, kAXTitleAttribute) as String? }.filter { !$0.isEmpty && $0 != name }.prefix(4)
        return titles.isEmpty ? name : "\(name) (windows: \(titles.joined(separator: ", ")))"
    })
case "front":
    emit(NSWorkspace.shared.frontmostApplication?.localizedName ?? "")
case "snapshot":
    guard let found = application(named: args.dropFirst().first) else { fail("app not found", code: 3) }
    emit(snapshot(found, onlyFront: !args.contains("--all-windows")))
case "text":
    guard let found = application(named: args.dropFirst().first) else { fail("app not found", code: 3) }
    emit(screenText(found))
case "value":
    let found = app(1, usage: "usage: ax value <app> <path>")
    guard args.count >= 3 else { fail("usage: ax value <app> <path>", code: 64) }
    let element = target(found, args[2])
    if isSecure(element) { finish(refused("POLICY_DENIED", "refusing to read a secure password field"), lease: nil) }
    emit(Outcome(ok: true, detail: (attribute(element, kAXValueAttribute) as String?) ?? ""))
case "focus":
    let found = app(1, usage: "usage: ax focus <app> <path>")
    guard args.count >= 3 else { fail("usage: ax focus <app> <path>", code: 64) }
    let element = target(found, args[2])
    let lease = acting()
    finish(focus(element), lease: lease)
case "press", "set":
    let found = app(1, usage: "usage: ax \(command) <app> <path> [text]")
    guard args.count >= 3 else { fail("usage: ax \(command) <app> <path> [text]", code: 64) }
    let element = target(found, args[2])
    let lease = acting()
    if headed { bringToFront(found) }
    showCursor(on: element, label: command == "press" ? "press" : "type")
    finish(command == "press" ? press(element) : setValue(element, args.count > 3 ? args[3] : ""), lease: lease, after: command == "set" ? element : nil)
case "confirm":
    let found = app(1, usage: "usage: ax confirm <app> <path>")
    guard args.count >= 3 else { fail("usage: ax confirm <app> <path>", code: 64) }
    let element = target(found, args[2])
    let lease = acting()
    showCursor(on: element, label: "confirm")
    finish(confirm(element), lease: lease)
case "activate":
    guard args.count > 1 else { fail("usage: ax activate <app>", code: 64) }
    if application(named: args[1]) == nil {
        let launcher = Process()
        launcher.executableURL = URL(fileURLWithPath: "/usr/bin/open")
        launcher.arguments = ["-a", args[1]]
        try? launcher.run()
        launcher.waitUntilExit()
        for _ in 0..<40 where application(named: args[1]) == nil { usleep(150000) }
        usleep(600000)
    }
    let found = app(1, usage: "usage: ax activate <app>")
    let lease = acting()
    finish(Outcome(ok: found.activate(), detail: "activate \(found.localizedName ?? "?")", mechanism: .semantic, retrySafe: true), lease: lease)
case "type":
    let found = app(1, usage: "usage: ax type <app> <text> --headed")
    guard args.count >= 3 else { fail("usage: ax type <app> <text> --headed", code: 64) }
    needsHeaded("type")
    let lease = acting()
    bringToFront(found)
    var outcome = typeText(args[2], to: found)
    outcome.mechanism = .physical
    if outcome.detail.hasPrefix("refused") { outcome = refused("NOT_FRONTMOST", outcome.detail) }
    finish(outcome, lease: lease)
case "key":
    let found = app(1, usage: "usage: ax key <app> <return|tab|escape|space|down|up> --headed")
    guard args.count >= 3 else { fail("usage: ax key <app> <name> --headed", code: 64) }
    // Some fields accept the confirm action and do nothing with it (Go to Folder on macOS 26),
    // so press the real key whenever real keys are allowed.
    if !headed, let semantic = semanticKey(args[2], to: found) {
        let lease = acting()
        finish(semantic, lease: lease)
    }
    needsHeaded("key")
    let lease = acting()
    bringToFront(found)
    var outcome = pressKey(args[2], to: found)
    outcome.mechanism = .physical
    if outcome.detail.hasPrefix("refused") { outcome = refused("NOT_FRONTMOST", outcome.detail) }
    finish(outcome, lease: lease)
case "bg-click":
    let found = app(1, usage: "usage: ax bg-click <app> <x> <y>")
    guard args.count >= 4, let x = Double(args[2]), let y = Double(args[3]) else { fail("usage: ax bg-click <app> <x> <y>", code: 64) }
    let lease = acting()
    finish(bgClick(x: x, y: y, to: found), lease: lease)
case "click", "rightclick", "doubleclick", "tripleclick", "move":
    guard args.count >= 3, let x = Double(args[1]), let y = Double(args[2]) else { fail("usage: ax \(command) <x> <y> --headed", code: 64) }
    needsHeaded(command)
    if command != "move", let blocked = offTargetOutcome(appName: targetAppFlag, at: CGPoint(x: x, y: y)) {
        finish(blocked, lease: nil)
    }
    let lease = acting()
    showCursor(at: CGPoint(x: x, y: y), label: command, click: command != "move")
    switch command {
    case "move": finish(moveTo(x: x, y: y), lease: lease)
    case "rightclick": finish(clickAt(x: x, y: y, button: .right), lease: lease)
    case "doubleclick": finish(clickAt(x: x, y: y, count: 2), lease: lease)
    case "tripleclick": finish(clickAt(x: x, y: y, count: 3), lease: lease)
    default: finish(clickAt(x: x, y: y), lease: lease)
    }
case "drag":
    guard args.count >= 5, let x = Double(args[1]), let y = Double(args[2]), let toX = Double(args[3]), let toY = Double(args[4]) else { fail("usage: ax drag <x> <y> <toX> <toY> --headed", code: 64) }
    needsHeaded("drag")
    if let blocked = offTargetOutcome(appName: targetAppFlag, at: CGPoint(x: x, y: y)) {
        finish(blocked, lease: nil)
    }
    let lease = acting()
    finish(dragFrom(x: x, y: y, toX: toX, toY: toY), lease: lease)
case "insert-after":
    let found = app(1, usage: "usage: ax insert-after <app> <path> <anchor> <text>")
    guard args.count >= 5 else { fail("usage: ax insert-after <app> <path> <anchor> <text>", code: 64) }
    let element = target(found, args[2])
    let lease = acting()
    showCursor(on: element, label: "type")
    let edit = insertAfter(element, anchor: args[3], text: args[4], app: found)
    _ = lease
    emit(edit)
    exit(edit.ok ? 0 : 1)
case "select-text":
    let found = app(1, usage: "usage: ax select-text <app> <path> <from> [<through>]")
    guard args.count >= 4 else { fail("usage: ax select-text <app> <path> <from> [<through>]", code: 64) }
    let element = target(found, args[2])
    let lease = acting()
    if headed { bringToFront(found) }
    let picked = selectText(element, from: args[3], through: args.count > 4 ? args[4] : "")
    _ = lease
    emit(picked)
    exit(picked.ok ? 0 : 1)
case "lines":
    let found = app(1, usage: "usage: ax lines <app> <path>")
    guard args.count >= 3 else { fail("usage: ax lines <app> <path>", code: 64) }
    emit(textLines(target(found, args[2])))
case "tick", "untick":
    let found = app(1, usage: "usage: ax tick <app> <path> <line text>")
    guard args.count >= 4 else { fail("usage: ax tick <app> <path> <line text>", code: 64) }
    let element = target(found, args[2])
    let lease = acting()
    showCursor(on: element, label: args[0])
    let ticked = tickLine(found, element, anchor: args[3], wanted: args[0] == "tick")
    _ = lease
    emit(ticked)
    exit(ticked.ok ? 0 : 1)
case "state":
    let found = app(1, usage: "usage: ax state <app> <path>")
    guard args.count >= 3 else { fail("usage: ax state <app> <path>", code: 64) }
    emit(state(of: target(found, args[2])))
case "check", "uncheck":
    let found = app(1, usage: "usage: ax \(command) <app> <path>")
    guard args.count >= 3 else { fail("usage: ax \(command) <app> <path>", code: 64) }
    let element = target(found, args[2])
    let lease = acting()
    showCursor(on: element, label: command)
    finish(setChecked(element, to: command == "check"), lease: lease)
case "menu":
    let found = app(1, usage: "usage: ax menu <app> <Menu> <Item> [<Sub item>...]")
    guard args.count >= 4 else { fail("usage: ax menu <app> <Menu> <Item> [<Sub item>...]", code: 64) }
    let lease = acting()
    let (item, problem) = menuItem(found, path: Array(args[2...]))
    guard let item else { finish(refused("MENU_NOT_FOUND", problem), lease: lease) }
    let enabled: Bool = attribute(item, kAXEnabledAttribute) ?? true
    guard enabled else { finish(refused("MENU_DISABLED", "\(args[2...].joined(separator: " > ")) is greyed out right now"), lease: lease) }
    let titleBox = menuTitleBox(found, args[2])
    if let titleBox { showCursor(at: CGPoint(x: titleBox.midX, y: titleBox.midY), label: "menu \(args[2...].joined(separator: " > "))", click: true) }
    let result = AXUIElementPerformAction(item, kAXPressAction as CFString)
    var outcome = Outcome(ok: result == .success, detail: "chose \(args[2...].joined(separator: " > ")) (AXPress \(result.rawValue))", delivery: result == .success ? .unverified : .notDelivered)
    outcome.box = titleBox.map { [$0.minX, $0.minY, $0.width, $0.height].map(Double.init) }
    finish(outcome, lease: lease)
case "clipboard":
    let board = NSPasteboard.general
    if args.count >= 3, args[1] == "write" {
        board.clearContents()
        board.setString(args[2], forType: .string)
        emit(Outcome(ok: board.string(forType: .string) == args[2], detail: "clipboard holds \(args[2].count) characters", delivery: .verified))
    } else {
        emit(Outcome(ok: true, detail: board.string(forType: .string) ?? ""))
    }
case "point":
    let found = app(1, usage: "usage: ax point <app> <x> <y>")
    guard args.count >= 4, let x = Double(args[2]), let y = Double(args[3]) else { fail("usage: ax point <app> <x> <y>", code: 64) }
    guard let hit = elementAt(x: x, y: y, in: found) else { fail("nothing at that point", code: 3) }
    emit(state(of: hit))
case "scroll":
    guard args.count >= 5, let x = Double(args[1]), let y = Double(args[2]), let dy = Int32(args[3]), let dx = Int32(args[4]) else { fail("usage: ax scroll <x> <y> <dy> <dx> --headed", code: 64) }
    needsHeaded("scroll")
    let lease = acting()
    finish(scrollAt(x: x, y: y, dy: dy, dx: dx), lease: lease)
default:
    fail("unknown command \(command)", code: 64)
}
