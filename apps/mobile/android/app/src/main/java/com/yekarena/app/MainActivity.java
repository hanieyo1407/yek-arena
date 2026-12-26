package com.yekarena.app;

import android.os.Bundle;
import android.webkit.WebView;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
  @Override
  protected void onCreate(Bundle state) {
    registerPlugin(YekLanPlugin.class);
    super.onCreate(state);
    // While this phone hosts, its web view runs the game for everybody and must not be thrown out first in the background.
    WebView web = getBridge().getWebView();
    if (android.os.Build.VERSION.SDK_INT >= 26) web.setRendererPriorityPolicy(WebView.RENDERER_PRIORITY_IMPORTANT, false);
    web.setOverScrollMode(WebView.OVER_SCROLL_NEVER);
  }
}
