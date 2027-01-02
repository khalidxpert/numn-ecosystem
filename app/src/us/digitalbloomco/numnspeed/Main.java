package us.digitalbloomco.numnspeed;

import android.app.Activity;
import android.content.Intent;
import android.content.IntentFilter;
import android.graphics.drawable.GradientDrawable;
import android.os.BatteryManager;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.view.Gravity;
import android.view.View;
import android.view.WindowManager;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import java.util.Locale;

/** Measures how fast this phone computes Numen work. No network permission, so nothing can leave the phone. */
public class Main extends Activity {
    static native void start(int threads);
    static native void stop();
    static native long count();

    static final int HOT = 430; // tenths of a degree
    private final Handler clock = new Handler(Looper.getMainLooper());
    private final int cores = Math.max(1, Runtime.getRuntime().availableProcessors());
    private final int[] threads = {1, Math.max(1, cores / 2), cores};
    private final int[] seconds = {20, 60, 30};
    private final double[] speed = new double[3];
    private TextView now, detail, result;
    private Button go, share;
    private boolean running;
    private int step, firstTemp, note;
    private long stepStart, warmStart, warmCount;

    @Override
    protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        int pad = dp(22);
        LinearLayout box = new LinearLayout(this);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setPadding(pad, pad, pad, pad);
        text(box, "NUMN speed test", 28, 0xFFF1EFFF, 20).setTypeface(null, 1);
        text(box, "This measures how fast your phone could mine NUMN. It takes about 2 minutes. It earns nothing, needs no address and has no internet access.", 17, 0xFFB1ADCA, 10);
        text(box, "Close other apps first. The phone will get warm.", 17, 0xFFFDE68A, 10);
        now = text(box, "", 40, 0xFFFACC15, 26);
        now.setTypeface(null, 1);
        detail = text(box, "Ready", 17, 0xFFF1EFFF, 4);
        go = button(box, "Start the test", 0xFFFACC15, 0xFF151000);
        result = text(box, "", 17, 0xFFF1EFFF, 22);
        result.setTextIsSelectable(true);
        share = button(box, "Share the result", 0xFF322F55, 0xFFF1EFFF);
        share.setVisibility(View.GONE);
        ScrollView scroll = new ScrollView(this);
        scroll.setBackgroundColor(0xFF0B0A14);
        scroll.setFitsSystemWindows(true);
        scroll.addView(box);
        setContentView(scroll);
        go.setOnClickListener(v -> { if (running) finishTest(1); else begin(); });
        share.setOnClickListener(v -> {
            Intent i = new Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, result.getText().toString());
            startActivity(Intent.createChooser(i, "Share the result"));
        });
        try {
            System.loadLibrary("numnspeed");
        } catch (UnsatisfiedLinkError e) {
            go.setEnabled(false);
            detail.setText("This phone has an older 32-bit system, which this test doesn't support.");
        }
    }

    private void begin() {
        if (temp() >= HOT) { detail.setText("The phone is already hot. Let it cool down first."); return; }
        running = true;
        java.util.Arrays.fill(speed, 0);
        firstTemp = temp();
        result.setText("");
        share.setVisibility(View.GONE);
        go.setText("Stop");
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        run(0);
    }

    private void run(int s) {
        step = s;
        warmStart = 0;
        start(threads[s]);
        stepStart = SystemClock.elapsedRealtime();
        clock.postDelayed(this::tick, 1000);
    }

    private void tick() {
        if (!running) return;
        long t = SystemClock.elapsedRealtime(), passed = t - stepStart;
        if (warmStart == 0 && passed >= 3000) { warmStart = t; warmCount = count(); }
        else if (warmStart > 0) speed[step] = (count() - warmCount) * 1000.0 / (t - warmStart);
        now.setText(speed[step] > 0 ? String.format(Locale.US, "%,.0f H/s", speed[step]) : "Measuring");
        long left = Math.max(0, seconds[step] - passed / 1000);
        detail.setText(String.format(Locale.US, "Part %d of 3: %d of %d processor cores, %d s left. Battery %.1f °C", step + 1, threads[step], cores, left, temp() / 10.0));
        if (temp() >= HOT) { finishTest(2); return; }
        if (left > 0) { clock.postDelayed(this::tick, 1000); return; }
        stop();
        if (step < 2) run(step + 1); else finishTest(0);
    }

    private void finishTest(int why) {
        running = false;
        note = why;
        clock.removeCallbacksAndMessages(null);
        stop();
        getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        go.setText("Test again");
        now.setText(speed[1] > 0 ? String.format(Locale.US, "%,.0f H/s", speed[1]) : "");
        detail.setText(why == 0 ? "Done" : why == 1 ? "Stopped" : "Stopped because the phone got too hot");
        StringBuilder b = new StringBuilder("NUMN speed test 1.0\n" + Build.MANUFACTURER + " " + Build.MODEL + ", Android " + Build.VERSION.RELEASE + "\n" + Build.HARDWARE + ", " + cores + " cores\n");
        for (int i = 0; i < 3; i++) b.append(String.format(Locale.US, "%d cores: %s\n", threads[i], speed[i] > 0 ? String.format(Locale.US, "%,.0f H/s", speed[i]) : "not measured"));
        b.append(String.format(Locale.US, "Battery: %.1f to %.1f °C", firstTemp / 10.0, temp() / 10.0));
        if (note == 2) b.append(", stopped by heat");
        result.setText(b);
        share.setVisibility(View.VISIBLE);
    }

    /** Battery temperature in tenths of a degree. */
    private int temp() {
        Intent i = registerReceiver(null, new IntentFilter(Intent.ACTION_BATTERY_CHANGED));
        return i == null ? 0 : i.getIntExtra(BatteryManager.EXTRA_TEMPERATURE, 0);
    }

    @Override
    protected void onStop() {
        super.onStop();
        if (running) finishTest(1);
    }

    private int dp(int v) { return Math.round(v * getResources().getDisplayMetrics().density); }

    private TextView text(LinearLayout box, String s, int size, int color, int top) {
        TextView t = new TextView(this);
        t.setText(s);
        t.setTextSize(size);
        t.setTextColor(color);
        t.setLineSpacing(0, 1.15f);
        t.setPadding(0, dp(top), 0, 0);
        box.addView(t);
        return t;
    }

    private Button button(LinearLayout box, String s, int back, int front) {
        Button b = new Button(this);
        b.setText(s);
        b.setAllCaps(false);
        b.setTextSize(18);
        b.setTextColor(front);
        b.setGravity(Gravity.CENTER);
        GradientDrawable g = new GradientDrawable();
        g.setColor(back);
        g.setCornerRadius(dp(12));
        b.setBackground(g);
        LinearLayout.LayoutParams p = new LinearLayout.LayoutParams(-1, dp(56));
        p.topMargin = dp(18);
        box.addView(b, p);
        return b;
    }
}
