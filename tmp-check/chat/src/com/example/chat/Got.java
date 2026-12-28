package com.example.chat;
import android.app.*; import android.content.*; import android.util.Log;
public class Got extends BroadcastReceiver {
  @Override public void onReceive(Context c, Intent i) {
    Log.i("CHATGOT", "to " + i.getStringExtra("who") + ": " + RemoteInput.getResultsFromIntent(i).getCharSequence("t"));
    c.getSystemService(NotificationManager.class).cancel(i.getIntExtra("id", 1));
  }
}
