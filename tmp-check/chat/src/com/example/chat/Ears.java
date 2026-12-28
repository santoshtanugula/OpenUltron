package com.example.chat;
import android.content.*; import android.os.*; import android.speech.*; import android.util.Log; import java.util.*;
/** A speech service for tests: it "hears" the lines sent by broadcast. */
public class Ears extends RecognitionService {
  static final Deque<String> lines = new ArrayDeque<>(); Callback now; final Handler h = new Handler(Looper.getMainLooper());
  @Override protected void onStartListening(Intent i, Callback cb) {
    now = cb; Log.i("CHATGOT", "ears " + i.getStringExtra(RecognizerIntent.EXTRA_LANGUAGE) + " names " + i.hasExtra("android.speech.extra.BIASING_STRINGS"));
    h.postDelayed(() -> { if (now != cb) return; try { String s = lines.poll(); if (s == null) { cb.error(SpeechRecognizer.ERROR_SPEECH_TIMEOUT); return; }
      Bundle b = new Bundle(); b.putStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION, new ArrayList<>(Collections.singletonList(s))); cb.results(b); } catch (RemoteException e) {} }, 2500);
  }
  @Override protected void onCancel(Callback cb) { now = null; }
  @Override protected void onStopListening(Callback cb) { now = null; }
  public static class Hear extends BroadcastReceiver { @Override public void onReceive(Context c, Intent i) { lines.add(new String(android.util.Base64.decode(i.getStringExtra("b"), 0), java.nio.charset.StandardCharsets.UTF_8)); } }
}
