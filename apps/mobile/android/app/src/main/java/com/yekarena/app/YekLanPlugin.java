package com.yekarena.app;

import android.Manifest;
import android.content.Context;
import android.content.Intent;
import android.net.ConnectivityManager;
import android.net.LinkProperties;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.net.NetworkRequest;
import android.net.Uri;
import android.net.wifi.WifiManager;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.view.WindowManager;
import androidx.activity.OnBackPressedCallback;
import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import java.util.HashMap;
import java.util.Iterator;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/** Gives the web layer the Relay, plus the few things only the system can do: locks, notifications, sharing, links and the back gesture. */
@CapacitorPlugin(name = "YekLan", permissions = @Permission(alias = "notifications", strings = Manifest.permission.POST_NOTIFICATIONS))
public class YekLanPlugin extends Plugin implements Relay.Events {
  private final ExecutorService slow = Executors.newCachedThreadPool();
  private final Handler main = new Handler(Looper.getMainLooper());
  private Relay relay;
  private WifiManager.MulticastLock multicast;
  private WifiManager.WifiLock wifi;
  private boolean hosting, browsing;
  private String name;
  private Map<String, String> meta = new HashMap<>();
  private final Runnable moved = () -> slow.execute(() -> relay.networkChanged(hosting ? name : null, meta));

  @Override
  public void load() {
    relay = new Relay(this);
    HostService.channels(getContext());
    WifiManager w = (WifiManager) getContext().getApplicationContext().getSystemService(Context.WIFI_SERVICE);
    if (w != null) {
      multicast = w.createMulticastLock("yek-arena"); multicast.setReferenceCounted(false);
      wifi = w.createWifiLock(Build.VERSION.SDK_INT >= 29 ? WifiManager.WIFI_MODE_FULL_LOW_LATENCY : WifiManager.WIFI_MODE_FULL_HIGH_PERF, "yek-arena"); wifi.setReferenceCounted(false);
    }
    ConnectivityManager net = (ConnectivityManager) getContext().getSystemService(Context.CONNECTIVITY_SERVICE);
    if (net != null) net.registerNetworkCallback(new NetworkRequest.Builder().addTransportType(NetworkCapabilities.TRANSPORT_WIFI).addTransportType(NetworkCapabilities.TRANSPORT_ETHERNET).build(), new ConnectivityManager.NetworkCallback() {
      private String before;
      @Override public void onLinkPropertiesChanged(Network n, LinkProperties p) { String now = p.getLinkAddresses().toString(); if (before != null && !before.equals(now)) changed(); before = now; }
      @Override public void onLost(Network n) { before = ""; changed(); }
    });
    getActivity().getOnBackPressedDispatcher().addCallback(getActivity(), new OnBackPressedCallback(true) { @Override public void handleOnBackPressed() { notifyListeners("back", new JSObject()); } });
  }

  private void changed() { main.removeCallbacks(moved); if (hosting || browsing) main.postDelayed(moved, 1200); }

  private void locks() {
    if (multicast != null) { if (hosting || browsing) multicast.acquire(); else if (multicast.isHeld()) multicast.release(); }
    if (wifi != null) { if (hosting) wifi.acquire(); else if (wifi.isHeld()) wifi.release(); }
    main.post(() -> { if (hosting) getActivity().getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON); else getActivity().getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON); });
  }

  private static Map<String, String> strings(JSObject o) {
    Map<String, String> m = new HashMap<>();
    if (o != null) for (Iterator<String> i = o.keys(); i.hasNext(); ) { String k = i.next(); m.put(k, o.optString(k)); }
    return m;
  }

  private interface Work { void run() throws Exception; }
  private void later(PluginCall call, Work work) { slow.execute(() -> { try { work.run(); } catch (Exception e) { call.reject(e.getMessage() == null ? "The local network is not available" : e.getMessage()); } }); }

  // ---- games on this network ------------------------------------------------------------------------------------

  @PluginMethod
  public void startHost(PluginCall call) {
    later(call, () -> {
      name = call.getString("name", "YEK! Arena"); meta = strings(call.getObject("meta"));
      hosting = true; locks();
      Relay.HostInfo h;
      try { h = relay.startHost(call.getInt("port", 7777), name, meta); } catch (Exception e) { hosting = false; locks(); throw e; }
      try { HostService.start(getContext()); } catch (RuntimeException e) { /* refused in the background: the game runs while the app is open */ }
      JSObject out = new JSObject(); out.put("port", h.port); out.put("addresses", new JSArray(h.addresses)); out.put("advertised", h.advertised);
      call.resolve(out);
    });
  }
  @PluginMethod public void advertise(PluginCall call) { later(call, () -> { name = call.getString("name", name); meta = strings(call.getObject("meta")); relay.advertise(name, meta); call.resolve(); }); }
  @PluginMethod public void stopHost(PluginCall call) { later(call, () -> { relay.stopHost(); hosting = false; locks(); HostService.stop(getContext()); call.resolve(); }); }
  @PluginMethod public void connect(PluginCall call) { later(call, () -> { JSObject out = new JSObject(); out.put("conn", relay.connect(call.getString("url", ""))); call.resolve(out); }); }
  /** Runs on the plugin thread, one call after the other, so that frames keep their order. */
  @PluginMethod public void send(PluginCall call) { relay.send(call.getInt("conn", -1), call.getString("text", "")); call.resolve(); }
  @PluginMethod public void close(PluginCall call) { relay.close(call.getInt("conn", -1)); call.resolve(); }
  @PluginMethod public void startBrowse(PluginCall call) { later(call, () -> { browsing = true; locks(); relay.startBrowse(); call.resolve(); }); }
  @PluginMethod public void stopBrowse(PluginCall call) { later(call, () -> { relay.stopBrowse(); browsing = false; locks(); call.resolve(); }); }
  @PluginMethod public void addresses(PluginCall call) { JSObject out = new JSObject(); out.put("list", new JSArray(Relay.addresses())); call.resolve(out); }

  @Override public void open(int conn, String addr, boolean inbound) { JSObject o = event("open"); o.put("conn", conn); o.put("addr", addr); o.put("inbound", inbound); notifyListeners("lan", o); }
  @Override public void message(int conn, String text) { JSObject o = event("message"); o.put("conn", conn); o.put("text", text); notifyListeners("lan", o); }
  @Override public void close(int conn) { JSObject o = event("close"); o.put("conn", conn); notifyListeners("lan", o); }
  @Override public void found(String id, String title, String host, int port, Map<String, String> info) {
    JSObject o = event("found"), m = new JSObject(); for (Map.Entry<String, String> e : info.entrySet()) m.put(e.getKey(), e.getValue());
    o.put("id", id); o.put("name", title); o.put("host", host); o.put("port", port); o.put("meta", m); notifyListeners("lan", o);
  }
  @Override public void lost(String id) { JSObject o = event("lost"); o.put("id", id); notifyListeners("lan", o); }
  private static JSObject event(String kind) { JSObject o = new JSObject(); o.put("ev", kind); return o; }

  // ---- the system -----------------------------------------------------------------------------------------------

  @PluginMethod public void askNotify(PluginCall call) { if (Build.VERSION.SDK_INT >= 33 && getPermissionState("notifications") != PermissionState.GRANTED) requestPermissionForAlias("notifications", call, "asked"); else call.resolve(); }
  @com.getcapacitor.annotation.PermissionCallback private void asked(PluginCall call) { call.resolve(); }
  @PluginMethod
  public void notify(PluginCall call) {
    NotificationManagerCompat m = NotificationManagerCompat.from(getContext());
    try {
      if (m.areNotificationsEnabled()) m.notify(2, new NotificationCompat.Builder(getContext(), HostService.TURNS).setSmallIcon(R.drawable.ic_stat_yek).setColor(0xFFC6FF00).setContentTitle(call.getString("title")).setContentText(call.getString("body")).setContentIntent(HostService.open(getContext())).setAutoCancel(true).build());
    } catch (SecurityException e) { /* the player said no to notifications */ }
    call.resolve();
  }
  @PluginMethod public void share(PluginCall call) { Intent i = new Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, call.getString("text", "")); getActivity().startActivity(Intent.createChooser(i, null)); call.resolve(); }
  @PluginMethod public void launchUrl(PluginCall call) { Uri u = getActivity().getIntent().getData(); JSObject o = new JSObject(); o.put("url", u == null ? JSObject.NULL : u.toString()); call.resolve(o); }
  @PluginMethod public void minimize(PluginCall call) { main.post(() -> getActivity().moveTaskToBack(true)); call.resolve(); }
  @Override protected void handleOnNewIntent(Intent i) { getActivity().setIntent(i); if (i.getData() != null) { JSObject o = new JSObject(); o.put("url", i.getData().toString()); notifyListeners("url", o, true); } }
  @Override protected void handleOnResume() { NotificationManagerCompat.from(getContext()).cancel(2); }
  @Override protected void handleOnDestroy() { HostService.stop(getContext()); slow.execute(() -> relay.shutdown()); }
}
