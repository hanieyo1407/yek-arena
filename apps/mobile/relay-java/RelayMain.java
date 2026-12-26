package com.yekarena.app;

import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.io.PrintStream;
import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.json.JSONArray;
import org.json.JSONObject;

/** Test only: drives the Android relay over stdin and stdout with the same messages as native/lan-core's lan-bridge. */
public final class RelayMain {
  private static final PrintStream OUT = new PrintStream(System.out, true, StandardCharsets.UTF_8);
  private static synchronized void print(JSONObject o) { OUT.println(o); }
  private static Map<String, String> map(JSONObject o) { Map<String, String> m = new HashMap<>(); if (o != null) for (String k : o.keySet()) m.put(k, o.getString(k)); return m; }

  public static void main(String[] args) throws Exception {
    Relay relay = new Relay(new Relay.Events() {
      @Override public void open(int c, String addr, boolean in) { print(new JSONObject().put("ev", "open").put("conn", c).put("addr", addr).put("inbound", in)); }
      @Override public void message(int c, String text) { print(new JSONObject().put("ev", "message").put("conn", c).put("text", text)); }
      @Override public void close(int c) { print(new JSONObject().put("ev", "close").put("conn", c)); }
      @Override public void found(String id, String name, String host, int port, Map<String, String> meta) { print(new JSONObject().put("ev", "found").put("id", id).put("name", name).put("host", host).put("port", port).put("meta", new JSONObject(meta))); }
      @Override public void lost(String id) { print(new JSONObject().put("ev", "lost").put("id", id)); }
    });
    ExecutorService slow = Executors.newCachedThreadPool();
    BufferedReader in = new BufferedReader(new InputStreamReader(System.in, StandardCharsets.UTF_8));
    for (String line; (line = in.readLine()) != null; ) {
      JSONObject m = new JSONObject(line);
      if (m.getString("cmd").equals("send")) { relay.send(m.getInt("conn"), m.getString("text")); continue; }
      slow.execute(() -> {
        try {
          Object ok = JSONObject.NULL;
          switch (m.getString("cmd")) {
            case "startHost": { Relay.HostInfo h = relay.startHost(m.optInt("port"), m.getString("name"), map(m.optJSONObject("meta"))); ok = new JSONObject().put("port", h.port).put("addresses", new JSONArray(h.addresses)).put("advertised", h.advertised); break; }
            case "advertise": relay.advertise(m.getString("name"), map(m.optJSONObject("meta"))); break;
            case "stopHost": relay.stopHost(); break;
            case "connect": ok = relay.connect(m.getString("url")); break;
            case "close": relay.close(m.getInt("conn")); break;
            case "startBrowse": relay.startBrowse(); break;
            case "stopBrowse": relay.stopBrowse(); break;
            case "addresses": ok = new JSONArray(Relay.addresses()); break;
            default: throw new Exception("Unknown command");
          }
          print(new JSONObject().put("id", m.getInt("id")).put("ok", ok));
        } catch (Exception e) { print(new JSONObject().put("id", m.getInt("id")).put("err", String.valueOf(e.getMessage()))); }
      });
    }
    System.exit(0);
  }
}
