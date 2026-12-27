package com.yekarena.app;

import java.net.Inet4Address;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.NetworkInterface;
import java.net.URI;
import java.nio.ByteBuffer;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Timer;
import java.util.TimerTask;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.BlockingQueue;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import javax.jmdns.JmDNS;
import javax.jmdns.ServiceEvent;
import javax.jmdns.ServiceInfo;
import javax.jmdns.ServiceListener;
import javax.jmdns.impl.JmDNSImpl;
import javax.jmdns.impl.ServiceInfoImpl;
import org.java_websocket.WebSocket;
import org.java_websocket.WebSocketImpl;
import org.java_websocket.client.WebSocketClient;
import org.java_websocket.drafts.Draft_6455;
import org.java_websocket.extensions.IExtension;
import org.java_websocket.handshake.ClientHandshake;
import org.java_websocket.handshake.ServerHandshake;
import org.java_websocket.protocols.IProtocol;
import org.java_websocket.protocols.Protocol;
import org.java_websocket.server.WebSocketServer;

/**
 * Carries text frames between this device and others on the same network, and announces and finds games. It knows no
 * rules: the game itself runs in the web layer. The class has no Android imports, so the LAN tests run it on a desktop
 * JVM against the Rust and Node relays (see apps/lan-host/test).
 */
public final class Relay {
  public interface Events {
    void open(int conn, String addr, boolean inbound);
    void message(int conn, String text);
    void close(int conn);
    void found(String id, String name, String host, int port, Map<String, String> meta);
    void lost(String id);
  }

  public static final class HostInfo {
    public final int port; public final List<String> addresses; public final boolean advertised;
    HostInfo(int port, List<String> addresses, boolean advertised) { this.port = port; this.addresses = addresses; this.advertised = advertised; }
  }

  private static final String SERVICE = "_yekarena._tcp.local.";
  private static final int PORTS = 16, MAX_CONNECTIONS = 40, MAX_FRAME = 64 * 1024, MAX_QUEUE = 512;
  private static final String[] VIRTUAL = { "docker", "veth", "br-", "virbr", "tun", "ppp", "rmnet", "ccmni", "pdp", "dummy" };

  private final Events events;
  private final Map<Integer, WebSocket> conns = new ConcurrentHashMap<>();
  private final AtomicInteger next = new AtomicInteger(1);
  private Server server;
  private int port;
  private List<JmDNS> mdns = new ArrayList<>();
  /** Touched only by the announcer thread, which keeps announcements in order. */
  private final Map<JmDNS, ServiceInfo> adverts = new HashMap<>();
  private final ExecutorService announcer = Executors.newSingleThreadExecutor((r) -> { Thread t = new Thread(r, "mdns"); t.setDaemon(true); return t; });
  private boolean browsing;

  public Relay(Events events) { this.events = events; }

  /** Private IPv4 addresses, real network adapters first. */
  public static List<String> addresses() {
    List<String> real = new ArrayList<>(), rest = new ArrayList<>();
    try {
      for (NetworkInterface n : Collections.list(NetworkInterface.getNetworkInterfaces())) {
        if (!n.isUp() || n.isLoopback()) continue;
        boolean virtual = false;
        for (String v : VIRTUAL) virtual |= n.getName().startsWith(v);
        for (InetAddress a : Collections.list(n.getInetAddresses())) {
          if (a instanceof Inet4Address && !a.isLoopbackAddress()) (virtual || !a.isSiteLocalAddress() ? rest : real).add(a.getHostAddress());
        }
      }
    } catch (Exception e) { /* no network: the list stays empty and the app says so */ }
    Collections.sort(real); Collections.sort(rest); real.addAll(rest);
    return real;
  }

  private static Draft_6455 draft() {
    return new Draft_6455(Collections.<IExtension>emptyList(), Collections.<IProtocol>singletonList(new Protocol("")), MAX_FRAME);
  }

  // ---- sockets ------------------------------------------------------------------------------------------------

  /** Listens on the wanted port, or on the next free one of the fifteen after it, and announces the game. */
  public synchronized HostInfo startHost(int wanted, String name, Map<String, String> meta) throws Exception {
    stopHost();
    int first = wanted == 0 ? 7777 : wanted;
    for (int p = first; p < first + PORTS; p++) {
      Server s = new Server(p);
      if (!s.listen()) continue;
      server = s; port = p;
      boolean advertised = true;
      try { advertise(name, meta); } catch (Exception e) { advertised = false; }
      return new HostInfo(p, addresses(), advertised);
    }
    throw new Exception("Every port from 7777 to 7792 is in use");
  }

  public synchronized void stopHost() {
    if (server == null) return;
    withdraw();
    Server s = server; server = null; s.end();
  }

  /** Dials a host. The web view's own sockets may not use ws:// from a secure page, so this one does. */
  public int connect(String url) throws Exception {
    if (!url.startsWith("ws://")) throw new Exception("Local games use ws:// addresses");
    Client c = new Client(URI.create(url));
    if (!c.connectBlocking(6, TimeUnit.SECONDS)) { c.close(); throw new Exception("The host did not answer"); }
    return c.id;
  }

  public boolean send(int conn, String text) {
    WebSocket ws = conns.get(conn);
    if (ws == null || !ws.isOpen()) return false;
    // A long queue means that the other side has stopped reading.
    WebSocket raw = ws instanceof Client ? ((Client) ws).getConnection() : ws;
    if (raw instanceof WebSocketImpl && ((WebSocketImpl) raw).outQueue.size() > MAX_QUEUE) { ws.close(); return false; }
    try { ws.send(text); return true; } catch (RuntimeException e) { return false; }
  }

  public void close(int conn) { WebSocket ws = conns.get(conn); if (ws != null) ws.close(); }

  private void drop(int id) { if (conns.remove(id) != null) events.close(id); }

  private final class Server extends WebSocketServer {
    private final BlockingQueue<Boolean> up = new ArrayBlockingQueue<>(4);
    private final Timer nudge = new Timer("relay-nudge", true);
    Server(int port) { super(new InetSocketAddress(port), 1, Collections.singletonList(draft())); setReuseAddr(true); setTcpNoDelay(true); setConnectionLostTimeout(0); setDaemon(true); }
    boolean listen() throws InterruptedException {
      start();
      Boolean ok = up.poll(5, TimeUnit.SECONDS);
      return ok != null && ok;
    }
    /**
     * The library's selector thread switches writing off after its queue ran empty. A frame queued between those two
     * steps would wait for the next one, so anything left over is asked for again.
     */
    @Override public void onStart() {
      nudge.schedule(new TimerTask() {
        @Override public void run() { for (WebSocket ws : getConnections()) if (ws.hasBufferedData()) onWriteDemand(ws); }
      }, 50, 50);
      up.offer(true);
    }
    void end() { nudge.cancel(); try { stop(400); } catch (InterruptedException e) { Thread.currentThread().interrupt(); } }
    @Override public void onError(WebSocket ws, Exception e) { if (ws == null) up.offer(false); }
    @Override public void onOpen(WebSocket ws, ClientHandshake h) {
      if (conns.size() >= MAX_CONNECTIONS) { ws.close(); return; }
      int id = next.getAndIncrement(); ws.setAttachment(id); conns.put(id, ws);
      events.open(id, String.valueOf(ws.getRemoteSocketAddress()).replaceFirst("^.*/", ""), true);
    }
    @Override public void onMessage(WebSocket ws, String text) { Integer id = ws.getAttachment(); if (id != null) events.message(id, text); }
    @Override public void onMessage(WebSocket ws, ByteBuffer data) { ws.close(); }
    @Override public void onClose(WebSocket ws, int code, String why, boolean remote) { Integer id = ws.getAttachment(); if (id != null) drop(id); }
  }

  private final class Client extends WebSocketClient {
    volatile int id;
    private final String url;
    Client(URI uri) { super(uri, draft(), null, 6000); url = uri.toString(); setTcpNoDelay(true); setConnectionLostTimeout(0); setDaemon(true); }
    @Override public void onOpen(ServerHandshake h) { id = next.getAndIncrement(); conns.put(id, this); events.open(id, url, false); }
    @Override public void onMessage(String text) { events.message(id, text); }
    @Override public void onClose(int code, String why, boolean remote) { if (id != 0) drop(id); }
    @Override public void onError(Exception e) { /* onClose follows */ }
  }

  // ---- finding games --------------------------------------------------------------------------------------------

  /** One responder per network, for example Wi-Fi and the phone's own hotspot. */
  private void responders() throws Exception {
    if (!mdns.isEmpty()) return;
    for (String a : addresses()) {
      if (mdns.size() == 3) break;
      // The name is the address itself: JmDNS 3.6.1's HostInfo then short-circuits on getHostAddress() and never
      // calls getHostName(), whose PTR reverse lookup can block for seconds per interface (resolver timeout)
      // and delay discovery by that much for every responder created.
      try { mdns.add(JmDNS.create(InetAddress.getByName(a), a)); } catch (Exception e) { /* that network refuses multicast */ }
    }
    if (mdns.isEmpty()) throw new Exception("This network does not allow automatic discovery");
    if (browsing) for (JmDNS m : mdns) m.addServiceListener(SERVICE, new Finder());
  }

  /**
   * Publishes the game, or refreshes what others see about it. Joining the multicast group happens at once and fails
   * loudly; the announcement itself takes the library about two seconds and must not hold up the players.
   */
  public synchronized void advertise(String name, Map<String, String> meta) throws Exception {
    if (server == null) throw new Exception("Not hosting");
    responders();
    final Map<String, String> props = new HashMap<>(meta);
    props.put("name", name.length() > 40 ? name.substring(0, 40) : name);
    final String id = meta.containsKey("id") ? meta.get("id") : "game"; final int at = port; final List<JmDNS> now = mdns;
    announcer.execute(() -> {
      for (JmDNS m : now) try {
        ServiceInfo s = adverts.get(m);
        if (s != null && s.getPort() == at && id.equals(s.getName())) {
          // setText alone changes only the answers to later questions. Going round again (probe, then announce) tells those already listening.
          s.setText(props); ((ServiceInfoImpl) s).revertState(); ((JmDNSImpl) m).startProber();
          continue;
        }
        if (s != null) m.unregisterService(s);
        s = ServiceInfo.create(SERVICE, id, at, 0, 0, props); adverts.put(m, s); m.registerService(s);
      } catch (Exception e) { adverts.remove(m); }
    });
  }

  private void withdraw() { announcer.execute(() -> { for (Map.Entry<JmDNS, ServiceInfo> e : adverts.entrySet()) e.getKey().unregisterService(e.getValue()); adverts.clear(); }); }

  public synchronized void startBrowse() throws Exception {
    if (browsing) return;
    responders(); browsing = true;
    for (JmDNS m : mdns) m.addServiceListener(SERVICE, new Finder());
  }

  /** The responders keep running while a game is announced and are closed otherwise. */
  public synchronized void stopBrowse() {
    if (!browsing) return;
    browsing = false;
    if (server == null) closeResponders();
  }

  /** After a change of network the old responders are bound to addresses that no longer exist. */
  public synchronized void networkChanged(String name, Map<String, String> meta) {
    boolean was = browsing;
    closeResponders(); browsing = was;
    try { if (server != null && name != null) advertise(name, meta); else if (was) responders(); } catch (Exception e) { /* offline for now; the next change tries again */ }
  }

  private void closeResponders() {
    final List<JmDNS> old = mdns; mdns = new ArrayList<>();
    announcer.execute(() -> { for (JmDNS m : old) { adverts.remove(m); try { m.close(); } catch (Exception e) { /* already gone */ } } });
  }

  public void shutdown() { stopHost(); synchronized (this) { browsing = false; closeResponders(); } for (WebSocket ws : conns.values()) ws.close(); }

  private final class Finder implements ServiceListener {
    // No requestServiceInfo here: it blocks JmDNS's single dispatch thread for up to its 6s timeout, delaying
    // serviceResolved behind it. JmDNS's own collector already resolves added services and calls serviceResolved.
    @Override public void serviceAdded(ServiceEvent e) { }
    @Override public void serviceRemoved(ServiceEvent e) { events.lost(e.getName()); }
    @Override public void serviceResolved(ServiceEvent e) {
      ServiceInfo s = e.getInfo(); Inet4Address[] at = s.getInet4Addresses();
      if (at.length == 0) return;
      Map<String, String> meta = new HashMap<>();
      for (String k : Collections.list(s.getPropertyNames())) { String v = s.getPropertyString(k); if (v != null) meta.put(k, v); }
      String host = at[0].getHostAddress();
      for (Inet4Address a : at) if (a.getHostAddress().startsWith("192.168.")) { host = a.getHostAddress(); break; }
      events.found(e.getName(), meta.containsKey("name") ? meta.get("name") : e.getName(), host, s.getPort(), meta);
    }
  }
}
