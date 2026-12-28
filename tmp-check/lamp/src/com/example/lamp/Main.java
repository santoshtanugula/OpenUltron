package com.example.lamp;
import android.app.Activity; import android.content.Intent; import android.os.Bundle; import android.widget.*;
public class Main extends Activity {
  @Override public void onCreate(Bundle b) {
    super.onCreate(b); LinearLayout l = new LinearLayout(this); l.setOrientation(1); l.setPadding(40, 220, 40, 40);
    for (String t : new String[] {"My books", "Text", "About"}) { Button x = new Button(this); x.setText(t); x.setAllCaps(false); l.addView(x); if (t.equals("Text")) x.setOnClickListener((v) -> startActivity(new Intent(this, Look.class))); }
    setContentView(l);
  }
}
