package com.example.chat;
import android.app.*; import android.content.*; import android.graphics.drawable.Icon; import android.os.Bundle;
public class Main extends Activity {
  @Override public void onCreate(Bundle b) {
    super.onCreate(b);
    NotificationManager nm = getSystemService(NotificationManager.class);
    nm.createNotificationChannel(new NotificationChannel("c", "Messages", 3));
    String who = getIntent().getStringExtra("who"), text = getIntent().getStringExtra("text"); int id = getIntent().getIntExtra("id", 1);
    Icon i = Icon.createWithResource(this, android.R.drawable.stat_notify_chat);
    PendingIntent p = PendingIntent.getBroadcast(this, id, new Intent(this, Got.class).putExtra("who", who).putExtra("id", id), PendingIntent.FLAG_MUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    nm.notify(id, new Notification.Builder(this, "c").setSmallIcon(i).setGroup("g")
      .setStyle(new Notification.MessagingStyle(new Person.Builder().setName("Me").build()).addMessage(text, System.currentTimeMillis(), new Person.Builder().setName(who).build()))
      .addAction(new Notification.Action.Builder(i, "Reply", p).addRemoteInput(new RemoteInput.Builder("t").setLabel("Reply").build()).build()).build());
    nm.notify(99, new Notification.Builder(this, "c").setSmallIcon(i).setGroup("g").setGroupSummary(true).setContentTitle("Chat summary").setContentText("new messages").build());
    finish();
  }
}
