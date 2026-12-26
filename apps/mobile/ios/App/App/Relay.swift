import Foundation
import Network

/// What the Relay reports. The names match the events of the Rust and Java relays.
protocol RelayEvents: AnyObject {
    func open(_ conn: Int, addr: String, inbound: Bool)
    func message(_ conn: Int, text: String)
    func close(_ conn: Int)
    func found(id: String, name: String, host: String, port: Int, meta: [String: String])
    func lost(id: String)
}

/// Carries text frames between this device and others on the same network, and announces and finds games.
/// It knows no rules: the game itself runs in the web layer. All state is confined to `queue`, unless noted.
final class Relay: NSObject, NetServiceDelegate {
    struct HostInfo { let port: Int; let addresses: [String]; let advertised: Bool }
    struct Failure: LocalizedError { let errorDescription: String?; init(_ text: String) { errorDescription = text } }

    private static let service = "_yekarena._tcp"
    private static let ports = 16, maxConnections = 40, maxFrame = 64 * 1024, maxQueue = 512

    private final class Link { let nw: NWConnection; var queued = 0; init(_ nw: NWConnection) { self.nw = nw } }

    private weak var events: RelayEvents?
    private let queue = DispatchQueue(label: "yek.relay")
    private var links: [Int: Link] = [:], inbound = Set<Int>(), next = 1
    private var listener: NWListener?, browser: NWBrowser?
    private var resolving: [String: (service: NetService, meta: [String: String])] = [:] // used on the main thread only

    init(events: RelayEvents) { self.events = events; super.init() }

    private static func parameters() -> NWParameters {
        let tcp = NWProtocolTCP.Options(); tcp.noDelay = true; tcp.connectionTimeout = 6
        let ws = NWProtocolWebSocket.Options(); ws.autoReplyPing = true; ws.maximumMessageSize = maxFrame
        let p = NWParameters(tls: nil, tcp: tcp); p.allowLocalEndpointReuse = true; p.defaultProtocolStack.applicationProtocols.insert(ws, at: 0)
        return p
    }

    /// Private IPv4 addresses: Wi-Fi and personal hotspot first, mobile data never.
    static func addresses() -> [String] {
        var head: UnsafeMutablePointer<ifaddrs>?; guard getifaddrs(&head) == 0 else { return [] }; defer { freeifaddrs(head) }
        var list: [(rank: Int, ip: String)] = []
        var at = head
        while let i = at?.pointee {
            at = i.ifa_next
            guard let sa = i.ifa_addr, sa.pointee.sa_family == sa_family_t(AF_INET), i.ifa_flags & UInt32(IFF_LOOPBACK) == 0 else { continue }
            let name = String(cString: i.ifa_name); if name.hasPrefix("pdp_ip") || name.hasPrefix("utun") || name.hasPrefix("ipsec") { continue }
            var text = [CChar](repeating: 0, count: Int(NI_MAXHOST))
            guard getnameinfo(sa, socklen_t(sa.pointee.sa_len), &text, socklen_t(text.count), nil, 0, NI_NUMERICHOST) == 0 else { continue }
            list.append((name.hasPrefix("en") ? 0 : name.hasPrefix("bridge") ? 1 : 2, String(cString: text)))
        }
        return list.sorted { ($0.rank, $0.ip) < ($1.rank, $1.ip) }.map(\.ip)
    }

    // MARK: Hosting

    /// Listens on the wanted port, or on the next free one of the fifteen after it, and announces the game.
    func startHost(port wanted: Int, name: String, meta: [String: String], done: @escaping (Result<HostInfo, Error>) -> Void) {
        queue.async { self.endHost(); self.listen(on: wanted == 0 ? 7777 : wanted, left: Relay.ports, name: name, meta: meta, done: done) }
    }

    private func listen(on port: Int, left: Int, name: String, meta: [String: String], done: @escaping (Result<HostInfo, Error>) -> Void) {
        guard left > 0, let p = NWEndpoint.Port(rawValue: UInt16(port)), let l = try? NWListener(using: Relay.parameters(), on: p) else { return done(.failure(Failure("Every port from 7777 to 7792 is in use"))) }
        var settled = false
        // The announcement either registers within three seconds or the system has refused it. Codes still work then.
        let settle = { (advertised: Bool) in
            if settled { return }; settled = true
            done(.success(HostInfo(port: port, addresses: Relay.addresses(), advertised: advertised)))
        }
        l.service = advert(name, meta)
        l.serviceRegistrationUpdateHandler = { change in if case .add = change { settle(true) } }
        l.newConnectionHandler = { [weak self] nw in
            guard let self = self, self.inbound.count < Relay.maxConnections else { return nw.cancel() }
            self.adopt(nw, addr: "\(nw.endpoint)", inbound: true, ready: nil)
        }
        l.stateUpdateHandler = { [weak self, weak l] state in
            guard let self = self else { return }
            switch state {
            case .ready: self.queue.asyncAfter(deadline: .now() + 3) { settle(false) }
            case .failed:
                l?.cancel(); if self.listener === l { self.listener = nil }
                if !settled { settled = true; self.listen(on: port + 1, left: left - 1, name: name, meta: meta, done: done) }
            default: break
            }
        }
        listener = l; l.start(queue: queue)
    }

    private func advert(_ name: String, _ meta: [String: String]) -> NWListener.Service {
        var txt = meta; txt["name"] = String(name.prefix(40))
        return NWListener.Service(name: meta["id"] ?? "game", type: Relay.service, domain: nil, txtRecord: NWTXTRecord(txt))
    }

    /// Refreshes what others see about the game.
    func advertise(name: String, meta: [String: String], done: @escaping (Error?) -> Void) {
        queue.async { guard let l = self.listener else { return done(Failure("Not hosting")) }; l.service = self.advert(name, meta); done(nil) }
    }

    func stopHost(done: @escaping () -> Void) { queue.async { self.endHost(); done() } }

    private func endHost() {
        listener?.service = nil; listener?.cancel(); listener = nil
        for id in inbound { links[id]?.nw.cancel(); drop(id) }
    }

    // MARK: Connections

    /// Dials a host. Local games use ws://, which the web view may not open from its secure page.
    func connect(_ url: String, done: @escaping (Result<Int, Error>) -> Void) {
        guard let u = URL(string: url), u.scheme == "ws" else { return done(.failure(Failure("Local games use ws:// addresses"))) }
        queue.async {
            let nw = NWConnection(to: .url(u), using: Relay.parameters()); var settled = false
            let finish: (Result<Int, Error>) -> Void = { r in if !settled { settled = true; done(r) } }
            self.adopt(nw, addr: url, inbound: false, ready: finish)
            self.queue.asyncAfter(deadline: .now() + 6) { if !settled { nw.cancel(); finish(.failure(Failure("The host did not answer"))) } }
        }
    }

    private func adopt(_ nw: NWConnection, addr: String, inbound isInbound: Bool, ready: ((Result<Int, Error>) -> Void)?) {
        var id = 0
        nw.stateUpdateHandler = { [weak self] state in
            guard let self = self else { return }
            switch state {
            case .ready where id == 0:
                id = self.next; self.next += 1; self.links[id] = Link(nw); if isInbound { self.inbound.insert(id) }
                self.events?.open(id, addr: addr, inbound: isInbound); ready?(.success(id)); self.receive(id, nw)
            // While iOS asks the player to allow the local network, a connection waits too. Only a clear refusal ends it before the time limit.
            case .waiting(.posix(.ECONNREFUSED)), .failed: nw.cancel(); ready?(.failure(Failure("Could not reach the host"))); if id != 0 { self.drop(id) }
            case .waiting where id != 0: nw.cancel(); self.drop(id)
            case .cancelled: nw.stateUpdateHandler = nil; if id != 0 { self.drop(id) }
            default: break
            }
        }
        nw.start(queue: queue)
    }

    private func receive(_ id: Int, _ nw: NWConnection) {
        nw.receiveMessage { [weak self] data, context, _, error in
            guard let self = self, self.links[id] != nil else { return }
            let kind = (context?.protocolMetadata(definition: NWProtocolWebSocket.definition) as? NWProtocolWebSocket.Metadata)?.opcode
            if error != nil || kind == .close || kind == nil { nw.cancel(); return self.drop(id) }
            if kind == .text, let data = data, let text = String(data: data, encoding: .utf8) { self.events?.message(id, text: text) }
            self.receive(id, nw)
        }
    }

    func send(_ id: Int, _ text: String) {
        queue.async {
            guard let link = self.links[id] else { return }
            // A long queue means that the other side has stopped reading.
            if link.queued > Relay.maxQueue { link.nw.cancel(); return self.drop(id) }
            link.queued += 1
            let context = NWConnection.ContentContext(identifier: "text", metadata: [NWProtocolWebSocket.Metadata(opcode: .text)])
            link.nw.send(content: Data(text.utf8), contentContext: context, isComplete: true, completion: .contentProcessed { [weak self] error in link.queued -= 1; if error != nil { link.nw.cancel(); self?.drop(id) } })
        }
    }

    func close(_ id: Int) { queue.async { self.links[id]?.nw.cancel(); self.drop(id) } }
    private func drop(_ id: Int) { inbound.remove(id); if links.removeValue(forKey: id) != nil { events?.close(id) } }

    // MARK: Finding games

    func startBrowse(done: @escaping (Error?) -> Void) {
        queue.async {
            if self.browser != nil { return done(nil) }
            let b = NWBrowser(for: .bonjourWithTXTRecord(type: Relay.service, domain: nil), using: NWParameters()); var settled = false
            let finish: (Error?) -> Void = { e in if !settled { settled = true; done(e) } }
            b.stateUpdateHandler = { [weak self] state in
                let refused = Failure("Allow YEK! Arena to use the local network in the iPhone settings")
                switch state {
                case .ready: finish(nil)
                // Reported when access is not allowed, but also while the question is still on the screen. The search goes on, so a late yes works.
                case .waiting: self?.queue.asyncAfter(deadline: .now() + 12) { finish(refused) }
                case .failed: b.cancel(); if self?.browser === b { self?.browser = nil }; finish(refused)
                default: break
                }
            }
            b.browseResultsChangedHandler = { [weak self] _, changes in
                for c in changes {
                    switch c {
                    case .added(let r): self?.resolve(r)
                    case .changed(old: _, new: let r, flags: _): self?.resolve(r)
                    case .removed(let r): if case .service(let name, _, _, _) = r.endpoint { self?.events?.lost(id: name) }
                    default: break
                    }
                }
            }
            self.browser = b; b.start(queue: self.queue)
        }
    }
    func stopBrowse() { queue.async { self.browser?.cancel(); self.browser = nil } }

    /// The browser names games but not their addresses, which the app shows and other phones may type. NetService still looks them up.
    private func resolve(_ r: NWBrowser.Result) {
        guard case .service(let name, let type, let domain, _) = r.endpoint else { return }
        var meta: [String: String] = [:]; if case .bonjour(let txt) = r.metadata { meta = txt.dictionary }
        DispatchQueue.main.async {
            let s = NetService(domain: domain.isEmpty ? "local." : domain, type: type, name: name); s.delegate = self; self.resolving[name] = (s, meta); s.resolve(withTimeout: 5)
        }
    }
    func netServiceDidResolveAddress(_ s: NetService) {
        var hosts: [String] = []
        for d in s.addresses ?? [] {
            d.withUnsafeBytes { raw in
                guard let sa = raw.baseAddress?.assumingMemoryBound(to: sockaddr.self), sa.pointee.sa_family == sa_family_t(AF_INET) else { return }
                var text = [CChar](repeating: 0, count: Int(NI_MAXHOST)); if getnameinfo(sa, socklen_t(d.count), &text, socklen_t(text.count), nil, 0, NI_NUMERICHOST) == 0 { hosts.append(String(cString: text)) }
            }
        }
        guard let host = hosts.first(where: { $0.hasPrefix("192.168.") }) ?? hosts.first else { return }
        let meta = resolving.removeValue(forKey: s.name)?.meta ?? [:]
        events?.found(id: s.name, name: meta["name"] ?? s.name, host: host, port: s.port, meta: meta)
    }
    func netService(_ s: NetService, didNotResolve error: [String: NSNumber]) { resolving[s.name] = nil }
}
