package com.example.lamp;
import android.app.Activity; import android.content.SharedPreferences; import android.os.Bundle; import android.util.Log; import android.widget.*;
public class Look extends Activity {
  @Override public void onCreate(Bundle b) {
    super.onCreate(b); LinearLayout l = new LinearLayout(this); l.setOrientation(1); l.setPadding(40, 220, 40, 40); SharedPreferences p = getSharedPreferences("p", 0);
    TextView t = new TextView(this); t.setText("Once upon a time"); Switch s = new Switch(this); s.setText("Big words"); s.setTextSize(20); s.setMinHeight(100); s.setChecked(p.getBoolean("big", false)); t.setTextSize(s.isChecked() ? 34 : 16);
    s.setOnCheckedChangeListener((v, on) -> { p.edit().putBoolean("big", on).commit(); t.setTextSize(on ? 34 : 16); Log.i("LAMP", "big " + on); });
    l.addView(s); l.addView(t); setContentView(l);
  }
}
