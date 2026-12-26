package com.yekarena.app;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.os.Build;
import android.os.IBinder;
import androidx.core.app.NotificationCompat;
import androidx.core.app.ServiceCompat;
import androidx.core.content.ContextCompat;

/** Keeps the app alive while it hosts a local game, with the notification that Android requires for that. */
public class HostService extends Service {
  static final String CHANNEL = "hosting", TURNS = "turns";

  static void start(Context c) { ContextCompat.startForegroundService(c, new Intent(c, HostService.class)); }
  static void stop(Context c) { c.stopService(new Intent(c, HostService.class)); }

  static void channels(Context c) {
    if (Build.VERSION.SDK_INT < 26) return;
    NotificationManager m = c.getSystemService(NotificationManager.class);
    m.createNotificationChannel(new NotificationChannel(CHANNEL, c.getString(R.string.channel_hosting), NotificationManager.IMPORTANCE_LOW));
    m.createNotificationChannel(new NotificationChannel(TURNS, c.getString(R.string.channel_turns), NotificationManager.IMPORTANCE_DEFAULT));
  }

  static PendingIntent open(Context c) {
    Intent i = new Intent(c, MainActivity.class).setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
    return PendingIntent.getActivity(c, 0, i, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
  }

  @Override
  public int onStartCommand(Intent intent, int flags, int id) {
    channels(this);
    Notification n = new NotificationCompat.Builder(this, CHANNEL).setSmallIcon(R.drawable.ic_stat_yek).setColor(0xFFC6FF00)
        .setContentTitle(getString(R.string.hosting_title)).setContentText(getString(R.string.hosting_text)).setContentIntent(open(this)).setOngoing(true).build();
    ServiceCompat.startForeground(this, 1, n, Build.VERSION.SDK_INT >= 29 ? ServiceInfo.FOREGROUND_SERVICE_TYPE_CONNECTED_DEVICE : 0);
    return START_NOT_STICKY;
  }

  /** Swiping the app away ends the game, so the notification must go too. */
  @Override public void onTaskRemoved(Intent root) { stopSelf(); }
  @Override public IBinder onBind(Intent intent) { return null; }
}
