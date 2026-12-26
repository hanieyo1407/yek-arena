import Capacitor
import UIKit
import UserNotifications

/// Gives the web layer the Relay, plus the few things only the system can do.
@objc(YekLanPlugin)
public class YekLanPlugin: CAPPlugin, CAPBridgedPlugin, RelayEvents {
    public let identifier = "YekLanPlugin"
    public let jsName = "YekLan"
    public let pluginMethods: [CAPPluginMethod] = ["startHost", "advertise", "stopHost", "connect", "send", "close", "startBrowse", "stopBrowse", "addresses", "askNotify", "notify", "share", "launchUrl", "minimize"]
        .map { CAPPluginMethod(name: $0, returnType: CAPPluginReturnPromise) }

    private lazy var relay = Relay(events: self)
    private var hosting = false, grace: UIBackgroundTaskIdentifier = .invalid, firstUrl: String?

    override public func load() {
        let centre = NotificationCenter.default
        centre.addObserver(forName: .capacitorOpenURL, object: nil, queue: .main) { [weak self] note in
            guard let url = (note.object as? [String: Any])?["url"] as? URL else { return }
            self?.firstUrl = self?.firstUrl ?? url.absoluteString; self?.notifyListeners("url", data: ["url": url.absoluteString])
        }
        // iOS suspends apps shortly after they leave the screen. This buys a hosted game about half a minute.
        centre.addObserver(forName: UIApplication.didEnterBackgroundNotification, object: nil, queue: .main) { [weak self] _ in
            guard let self = self, self.hosting else { return }
            self.grace = UIApplication.shared.beginBackgroundTask { [weak self] in self?.endGrace() }
        }
        centre.addObserver(forName: UIApplication.willEnterForegroundNotification, object: nil, queue: .main) { [weak self] _ in self?.endGrace() }
    }
    private func endGrace() { if grace != .invalid { UIApplication.shared.endBackgroundTask(grace); grace = .invalid } }
    private func setHosting(_ on: Bool) { DispatchQueue.main.async { self.hosting = on; UIApplication.shared.isIdleTimerDisabled = on } }
    private func strings(_ o: JSObject?) -> [String: String] { (o ?? [:]).mapValues { "\($0)" } }

    // MARK: Games on this network

    @objc func startHost(_ call: CAPPluginCall) {
        relay.startHost(port: call.getInt("port") ?? 7777, name: call.getString("name") ?? "YEK! Arena", meta: strings(call.getObject("meta"))) { result in
            switch result {
            case .success(let h): self.setHosting(true); call.resolve(["port": h.port, "addresses": h.addresses, "advertised": h.advertised])
            case .failure(let e): call.reject(e.localizedDescription)
            }
        }
    }
    @objc func advertise(_ call: CAPPluginCall) { relay.advertise(name: call.getString("name") ?? "YEK! Arena", meta: strings(call.getObject("meta"))) { e in if let e = e { call.reject(e.localizedDescription) } else { call.resolve() } } }
    @objc func stopHost(_ call: CAPPluginCall) { relay.stopHost { self.setHosting(false); call.resolve() } }
    @objc func connect(_ call: CAPPluginCall) { relay.connect(call.getString("url") ?? "") { r in switch r { case .success(let id): call.resolve(["conn": id]); case .failure(let e): call.reject(e.localizedDescription) } } }
    @objc func send(_ call: CAPPluginCall) { relay.send(call.getInt("conn") ?? -1, call.getString("text") ?? ""); call.resolve() }
    @objc func close(_ call: CAPPluginCall) { relay.close(call.getInt("conn") ?? -1); call.resolve() }
    @objc func startBrowse(_ call: CAPPluginCall) { relay.startBrowse { e in if let e = e { call.reject(e.localizedDescription) } else { call.resolve() } } }
    @objc func stopBrowse(_ call: CAPPluginCall) { relay.stopBrowse(); call.resolve() }
    @objc func addresses(_ call: CAPPluginCall) { call.resolve(["list": Relay.addresses()]) }

    func open(_ conn: Int, addr: String, inbound: Bool) { notifyListeners("lan", data: ["ev": "open", "conn": conn, "addr": addr, "inbound": inbound]) }
    func message(_ conn: Int, text: String) { notifyListeners("lan", data: ["ev": "message", "conn": conn, "text": text]) }
    func close(_ conn: Int) { notifyListeners("lan", data: ["ev": "close", "conn": conn]) }
    func found(id: String, name: String, host: String, port: Int, meta: [String: String]) { notifyListeners("lan", data: ["ev": "found", "id": id, "name": name, "host": host, "port": port, "meta": meta]) }
    func lost(id: String) { notifyListeners("lan", data: ["ev": "lost", "id": id]) }

    // MARK: The system

    @objc func askNotify(_ call: CAPPluginCall) { UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .sound]) { _, _ in call.resolve() } }
    @objc func notify(_ call: CAPPluginCall) {
        let c = UNMutableNotificationContent(); c.title = call.getString("title") ?? ""; c.body = call.getString("body") ?? ""; c.sound = .default
        UNUserNotificationCenter.current().add(UNNotificationRequest(identifier: "turn", content: c, trigger: nil)); call.resolve()
    }
    @objc func share(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            guard let root = self.bridge?.viewController else { return call.reject("Nothing to share from") }
            let sheet = UIActivityViewController(activityItems: [call.getString("text") ?? ""], applicationActivities: nil)
            // An iPad shows the sheet as a bubble and crashes when it has nothing to point at.
            sheet.popoverPresentationController?.sourceView = root.view; sheet.popoverPresentationController?.sourceRect = CGRect(x: root.view.bounds.midX, y: root.view.bounds.midY, width: 0, height: 0)
            root.present(sheet, animated: true); call.resolve()
        }
    }
    @objc func launchUrl(_ call: CAPPluginCall) {
        if let url = firstUrl ?? ApplicationDelegateProxy.shared.lastURL?.absoluteString { call.resolve(["url": url]) } else { call.resolve(["url": NSNull()]) }
    }
    @objc func minimize(_ call: CAPPluginCall) { call.resolve() }
}

/// Registers the plugin that lives in the app itself and not in a package.
class MainViewController: CAPBridgeViewController {
    override open func capacitorDidLoad() { bridge?.registerPluginInstance(YekLanPlugin()) }
    override var prefersHomeIndicatorAutoHidden: Bool { true }
}
