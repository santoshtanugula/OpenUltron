package com.example.chat;
import android.app.Activity; import android.content.Intent; import android.graphics.Color; import android.graphics.drawable.GradientDrawable; import android.os.Bundle; import android.text.util.Linkify; import android.util.Base64; import android.util.Log; import android.widget.*;
/** A made-up chat: shows what was shared into it, with a link you can tap. */
public class Talk extends Activity {
  @Override public void onCreate(Bundle b) { super.onCreate(b); draw(getIntent()); }
  @Override public void onNewIntent(Intent i) { draw(i); }
  void draw(Intent i) {
    String t = i.getStringExtra(Intent.EXTRA_TEXT); if (t == null) t = "";
    Log.i("CHATGOT", "shared " + Base64.encodeToString(t.getBytes(), Base64.NO_WRAP));
    float d = getResources().getDisplayMetrics().density;
    LinearLayout l = new LinearLayout(this); l.setOrientation(1); l.setBackgroundColor(Color.parseColor("#ECE5DD")); l.setPadding((int)(16*d),(int)(60*d),(int)(16*d),0);
    TextView h = new TextView(this); h.setText("Mom"); h.setTextSize(22); h.setTextColor(Color.BLACK); l.addView(h);
    TextView v = new TextView(this); v.setText(t.replace("https://codewithnitish01.github.io/OpenUltron/", "http://10.0.2.2:8000/")); v.setTextSize(16); v.setTextColor(Color.BLACK); Linkify.addLinks(v, Linkify.WEB_URLS);
    GradientDrawable g = new GradientDrawable(); g.setColor(Color.parseColor("#DCF8C6")); g.setCornerRadius(14*d); v.setBackground(g); int p=(int)(12*d); v.setPadding(p,p,p,p);
    LinearLayout.LayoutParams q = new LinearLayout.LayoutParams(-1,-2); q.setMargins((int)(40*d),(int)(24*d),0,0); l.addView(v,q); setContentView(l);
  }
}
