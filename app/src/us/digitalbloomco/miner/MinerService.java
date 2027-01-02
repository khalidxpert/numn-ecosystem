package us.digitalbloomco.miner;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.ServiceInfo;
import android.os.BatteryManager;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.PowerManager;
import android.os.SystemClock;
import java.util.Locale;

/** Keeps mining after the app is closed, and pauses by itself when the phone is warm or the battery is low. */
public class MinerService extends Service {
    static final String POOL = "numnpool.digitalbloomco.us:3035", STOP = "stop";
    /** Battery temperature in tenths of a degree at which mining pauses, and at which it goes on. */
    static final int HOT = 400, COOL = 370;
    /** Battery percent at which mining pauses, and at which it goes on, so the phone can still make calls. */
    static final int EMPTY = 15, ENOUGH = 20;
    enum State { OFF, CONNECTING, MINING, NO_CHARGER, HOT, LOW }

    // What the screen shows. Written and read on the main thread only.
    static State state = State.OFF;
    static double speed;
    static long accepted, refused;
    static String problem = "";

    private final Handler clock = new Handler(Looper.getMainLooper());
    private final Runnable tick = this::tick;
    private PowerManager.WakeLock awake;
    private Prefs prefs;
    private boolean mining, cooling, low;
    private int threads;
    private long lastDone, lastAt, baseAccepted, baseRefused;
    private String shown = "";

    private final BroadcastReceiver power = new BroadcastReceiver() {
        @Override public void onReceive(Context c, Intent i) { clock.removeCallbacks(tick); tick(); }
    };

    static void start(Context c) {
        new Prefs(c).wanted(true);
        Intent i = new Intent(c, MinerService.class);
        if (Build.VERSION.SDK_INT >= 26) c.startForegroundService(i); else c.startService(i);
    }

    static void stop(Context c) {
        new Prefs(c).wanted(false);
        c.stopService(new Intent(c, MinerService.class));
    }

    @Override public IBinder onBind(Intent i) { return null; }

    @Override
    public void onCreate() {
        super.onCreate();
        prefs = new Prefs(this);
        accepted = refused = 0;
        awake = ((PowerManager) getSystemService(POWER_SERVICE)).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "numnminer:mining");
        awake.setReferenceCounted(false);
        if (Build.VERSION.SDK_INT >= 26) {
            NotificationChannel ch = new NotificationChannel("mining", "Mining", NotificationManager.IMPORTANCE_LOW);
            ch.setDescription("Shown while the miner is on");
            getSystemService(NotificationManager.class).createNotificationChannel(ch);
        }
        IntentFilter f = new IntentFilter(Intent.ACTION_POWER_CONNECTED);
        f.addAction(Intent.ACTION_POWER_DISCONNECTED);
        if (Build.VERSION.SDK_INT >= 33) registerReceiver(power, f, RECEIVER_NOT_EXPORTED); else registerReceiver(power, f);
    }

    @Override
    public int onStartCommand(Intent i, int flags, int id) {
        if (i != null && STOP.equals(i.getAction())) { prefs.wanted(false); stopSelf(); return START_NOT_STICKY; }
        try {
            if (Build.VERSION.SDK_INT >= 34) startForeground(1, note("Starting", ""), ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE);
            else startForeground(1, note("Starting", ""));
        } catch (RuntimeException e) { // Android refuses this when it brings the service back by itself
            stopSelf();
            return START_NOT_STICKY;
        }
        if (!prefs.wanted() || prefs.address().isEmpty() || !Native.READY) { stopSelf(); return START_NOT_STICKY; }
        clock.removeCallbacks(tick);
        tick();
        return START_STICKY;
    }

    private void tick() {
        Intent b = registerReceiver(null, new IntentFilter(Intent.ACTION_BATTERY_CHANGED));
        int temp = b == null ? 0 : b.getIntExtra(BatteryManager.EXTRA_TEMPERATURE, 0);
        boolean plugged = b != null && b.getIntExtra(BatteryManager.EXTRA_PLUGGED, 0) != 0;
        int level = b == null ? 100 : b.getIntExtra(BatteryManager.EXTRA_LEVEL, 100) * 100 / Math.max(1, b.getIntExtra(BatteryManager.EXTRA_SCALE, 100));
        cooling = temp >= HOT || cooling && temp > COOL;
        low = level < EMPTY || low && level < ENOUGH;
        State why = !plugged && !prefs.battery() ? State.NO_CHARGER : cooling ? State.HOT : low ? State.LOW : null;
        int want = Prefs.threads(prefs.power());
        if (why != null) { halt(); state = why; }
        else {
            if (mining && threads != want) halt();
            if (!mining) {
                threads = want;
                awake.acquire();
                Native.start(POOL, prefs.address() + ".phone", threads);
                mining = true;
                lastDone = 0;
                lastAt = SystemClock.elapsedRealtime();
                state = State.CONNECTING;
            } else measure();
        }
        tell();
        // The power broadcasts wake us at once. This only follows the temperature.
        clock.postDelayed(tick, mining ? 5000 : 30000);
    }

    private void measure() {
        String[] s = Native.stats().split("\\|", 5);
        if (s.length < 5) return;
        long done = Long.parseLong(s[1]), now = SystemClock.elapsedRealtime();
        if (now > lastAt) {
            double v = (done - lastDone) * 1000.0 / (now - lastAt);
            speed = speed > 0 && v > 0 ? speed * .6 + v * .4 : v;
        }
        lastDone = done;
        lastAt = now;
        accepted = baseAccepted + Long.parseLong(s[2]);
        refused = baseRefused + Long.parseLong(s[3]);
        problem = s[4];
        state = s[0].equals("1") ? State.MINING : State.CONNECTING;
    }

    private void halt() {
        if (!mining) return;
        measure();
        Native.stop();
        mining = false;
        speed = 0;
        baseAccepted = accepted;
        baseRefused = refused;
        if (awake.isHeld()) awake.release();
    }

    static String title(State s) {
        switch (s) {
            case MINING: return "Mining";
            case CONNECTING: return "Connecting to the pool";
            case NO_CHARGER: return "Waiting for the charger";
            case HOT: return "Cooling down";
            case LOW: return "Battery is low";
            default: return "Stopped";
        }
    }

    private void tell() {
        String t = title(state), x = state == State.MINING ? String.format(Locale.US, "%,.0f H/s, %,d results accepted", speed, accepted) : "";
        if ((t + x).equals(shown)) return;
        shown = t + x;
        ((NotificationManager) getSystemService(NOTIFICATION_SERVICE)).notify(1, note(t, x));
    }

    private Notification note(String title, String text) {
        PendingIntent open = PendingIntent.getActivity(this, 0, new Intent(this, Main.class), PendingIntent.FLAG_IMMUTABLE);
        PendingIntent stop = PendingIntent.getService(this, 1, new Intent(this, MinerService.class).setAction(STOP), PendingIntent.FLAG_IMMUTABLE);
        Notification.Builder b = Build.VERSION.SDK_INT >= 26 ? new Notification.Builder(this, "mining") : new Notification.Builder(this).setPriority(Notification.PRIORITY_LOW);
        b.setSmallIcon(R.drawable.bar).setContentTitle(title).setContentText(text).setContentIntent(open).setOngoing(true).setOnlyAlertOnce(true).setShowWhen(false);
        b.addAction(new Notification.Action.Builder(null, "Stop", stop).build());
        if (Build.VERSION.SDK_INT >= 31) b.setForegroundServiceBehavior(Notification.FOREGROUND_SERVICE_IMMEDIATE);
        return b.build();
    }

    @Override
    public void onDestroy() {
        clock.removeCallbacks(tick);
        halt();
        state = State.OFF;
        unregisterReceiver(power);
        super.onDestroy();
    }
}
