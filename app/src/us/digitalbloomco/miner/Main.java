package us.digitalbloomco.miner;

import android.Manifest;
import android.app.Activity;
import android.app.AlertDialog;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.PackageManager;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.os.BatteryManager;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.PowerManager;
import android.provider.Settings;
import android.text.InputType;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.widget.Button;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.Switch;
import android.widget.TextView;
import java.util.Locale;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

public class Main extends Activity {
    private static final int INK = 0xFFF1EFFF, SOFT = 0xFFB1ADCA, GOLD = 0xFFFACC15, GOOD = 0xFF4ADE80, WARN = 0xFFFDE68A, BAD = 0xFFFCA5A5, CARD = 0xFF14131F, LINE = 0xFF35325A, DARK = 0xFF151000;
    private final Handler clock = new Handler(Looper.getMainLooper());
    private final Runnable draw = this::draw;
    private Prefs prefs;
    private LinearLayout page;
    private TextView status, speed, hint, earned, sent, results, battery, upline, levels, bonus, board, message;
    private Button go, background;
    private final Button[] power = new Button[3];
    private String link = "";

    @Override
    protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        prefs = new Prefs(this);
        getWindow().setStatusBarColor(0xFF0B0A14);
        getWindow().setNavigationBarColor(0xFF0B0A14);
        takeInvite(getIntent());
        show();
    }

    @Override
    protected void onNewIntent(Intent i) { super.onNewIntent(i); setIntent(i); takeInvite(i); show(); }

    private void takeInvite(Intent i) {
        Uri u = i == null ? null : i.getData();
        if (u != null && prefs.address().isEmpty()) prefs.invite(code(u.toString()));
    }

    /** The code in a pasted link or the code alone, or "" when there is none. */
    static String code(String s) {
        s = s.trim();
        int q = s.indexOf("r=");
        if (q >= 0) s = s.substring(q + 2);
        int e = 0;
        while (e < s.length() && Character.isLetterOrDigit(s.charAt(e))) e++;
        s = s.substring(0, e);
        return s.length() >= 5 && s.length() <= 20 ? s : "";
    }

    private void show() {
        clock.removeCallbacks(draw);
        status = null;
        page = new LinearLayout(this);
        page.setOrientation(LinearLayout.VERTICAL);
        page.setPadding(dp(20), dp(20), dp(20), dp(32));
        ScrollView s = new ScrollView(this);
        s.setBackgroundColor(0xFF0B0A14);
        s.setFitsSystemWindows(true);
        s.addView(page);
        setContentView(s);
        if (!Native.READY) { text(page, "NUMN Miner", 28, INK, 8).setTypeface(Typeface.DEFAULT_BOLD); text(page, "This phone has an older 32-bit system, which the miner doesn't support.", 17, BAD, 12); }
        else if (prefs.address().isEmpty()) setup();
        else home();
    }

    // First start

    private void setup() {
        text(page, "Mine NUMN with your phone", 28, INK, 8).setTypeface(Typeface.DEFAULT_BOLD);
        text(page, "Press start and leave it. It keeps mining after you close the app, on the charger and on battery.", 17, SOFT, 10);
        LinearLayout c = card(20);
        text(c, "Your NUMN address, starting with nu", 15, SOFT, 0);
        EditText address = field(c, "nu");
        text(c, "Invite link or code, if a friend sent you one", 15, SOFT, 16);
        EditText invite = field(c, "Optional");
        invite.setText(prefs.invite());
        message = text(c, "", 16, BAD, 12);
        Button ok = button(c, "Continue", GOLD, DARK, 14);
        ok.setOnClickListener(v -> join(ok, address.getText().toString().trim(), invite.getText().toString().trim()));
        Button wallet = button(c, "I have no address yet", 0xFF322F55, INK, 10);
        wallet.setOnClickListener(v -> open("https://wallet.numen-network.org/"));
        text(page, "Your address is public and safe to enter. Your recovery words are not: never type them here or on any website.", 16, WARN, 18);
        text(page, "NUMN is worth very little today. Mining uses power, warms the phone and wears the battery a little over time.", 16, SOFT, 12);
        footer();
    }

    private void join(Button ok, String address, String invite) {
        if (address.contains(" ")) { say("Enter only the address. Never type your recovery words.", BAD); return; }
        if (!Native.valid(address)) { say("That is not a NUMN address. Copy it again from the wallet. It starts with nu, not 0x.", BAD); return; }
        String code = code(invite);
        if (!invite.isEmpty() && code.isEmpty()) { say("That invite link is not complete. Paste it again or leave it empty.", BAD); return; }
        ok.setEnabled(false);
        say("Checking", SOFT);
        Net.call(Net.SITE + "/ref-api/join", json("address", address, "code", code), d -> {
            ok.setEnabled(true);
            if (isFinishing()) return;
            String note = d == null ? "offline" : d.optString("note");
            // Without a saved invite the friend would lose the bonus for good, so this one has to work first.
            if (!code.isEmpty() && (note.equals("offline") || note.equals("later"))) { say("The invite couldn't be saved. Check your internet and try again.", BAD); return; }
            if (note.equals("unknown")) { say("This invite code doesn't exist. Check it, or leave it empty.", BAD); return; }
            prefs.address(address);
            prefs.invite("");
            show();
            if (note.equals("mined")) tell("This address has mined in our pool before, so the invite can't be added to it.");
            if (note.equals("has")) tell("This address already belongs to another invite, and that stays.");
        });
    }

    // Everyday screen

    private void home() {
        status = text(page, "", 18, INK, 6);
        speed = text(page, "", 46, GOLD, 2);
        speed.setTypeface(Typeface.DEFAULT_BOLD);
        hint = text(page, "", 16, SOFT, 2);
        go = button(page, "", GOLD, DARK, 16);
        go.setOnClickListener(v -> toggle());

        LinearLayout c = card(20);
        earned = row(c, "Earned in the pool");
        sent = row(c, "Sent to your wallet");
        results = row(c, "Results accepted");
        battery = row(c, "Battery temperature");

        LinearLayout p = card(14);
        text(p, "Power", 18, INK, 0).setTypeface(Typeface.DEFAULT_BOLD);
        LinearLayout r = new LinearLayout(this);
        String[] names = {"Light", "Normal", "Full"};
        for (int i = 0; i < 3; i++) {
            int level = i;
            Button b = power[i] = new Button(this);
            b.setText(names[i] + "\n" + cores(Prefs.threads(i)));
            b.setAllCaps(false);
            b.setTextSize(15);
            b.setPadding(0, dp(6), 0, dp(6));
            b.setOnClickListener(v -> { prefs.power(level); paintPower(); if (MinerService.state != MinerService.State.OFF) MinerService.start(this); });
            LinearLayout.LayoutParams l = new LinearLayout.LayoutParams(0, dp(62), 1);
            l.leftMargin = i == 0 ? 0 : dp(8);
            r.addView(b, l);
        }
        LinearLayout.LayoutParams rl = new LinearLayout.LayoutParams(-1, -2);
        rl.topMargin = dp(12);
        p.addView(r, rl);
        paintPower();
        Switch s = new Switch(this);
        s.setText("Mine on battery too");
        s.setTextSize(17);
        s.setTextColor(INK);
        s.setChecked(prefs.battery());
        s.setPadding(0, dp(14), 0, dp(4));
        s.setOnCheckedChangeListener((v, on) -> { prefs.battery(on); if (MinerService.state != MinerService.State.OFF) MinerService.start(this); });
        p.addView(s);
        text(p, "On battery the phone runs empty in a few hours. Mining pauses at 15% battery and at 40 °C, and goes on by itself.", 15, SOFT, 6);
        background = button(p, "Keep mining in the background", 0xFF322F55, INK, 12);
        background.setOnClickListener(v -> allowBackground());

        LinearLayout f = card(14);
        text(f, "Invite friends", 18, INK, 0).setTypeface(Typeface.DEFAULT_BOLD);
        text(f, "You get 5% on top of what a friend mines, 2.5% from their friends and 2.5% from the next level. We pay it, so they keep everything.", 15, SOFT, 6);
        upline = row(f, "You were invited by");
        levels = row(f, "Friends on levels 1, 2, 3");
        bonus = row(f, "Your bonus");
        Button share = button(f, "Share my link", GOLD, DARK, 14);
        share.setOnClickListener(v -> {
            if (link.isEmpty()) { tell("Your link isn't loaded yet. Check your internet."); loadInvite(); return; }
            String t = "Mine NUMN with me. It's free and works on your phone. Open my link and enter your NUMN address first: " + link;
            startActivity(Intent.createChooser(new Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, t), "Share my link"));
        });

        LinearLayout t = card(14);
        text(t, "Top inviters", 18, INK, 0).setTypeface(Typeface.DEFAULT_BOLD);
        board = text(t, "Loading", 15, SOFT, 8);

        LinearLayout e = card(14);
        text(e, "More from Digital Bloom", 18, INK, 0).setTypeface(Typeface.DEFAULT_BOLD);
        button(e, "Free daily spin", 0xFF322F55, INK, 12).setOnClickListener(v -> open(Net.SITE + "/spin/"));
        button(e, "NUMN ecosystem: chat, sell, learn", 0xFF322F55, INK, 10).setOnClickListener(v -> open(Net.SITE + "/ecosystem/"));
        button(e, "Our pool", 0xFF322F55, INK, 10).setOnClickListener(v -> open("https://numnpool.digitalbloomco.us/dashboard/"));

        String a = prefs.address();
        text(page, "Mining to " + a.substring(0, 7) + "…" + a.substring(a.length() - 6), 15, SOFT, 18);
        Button change = button(page, "Use another address", 0xFF14131F, SOFT, 8);
        change.setOnClickListener(v -> new AlertDialog.Builder(this).setMessage("Use another address? Mining stops first. What this address earned stays in the pool and is still sent to it.")
            .setPositiveButton("Change", (d, w) -> { MinerService.stop(this); prefs.address(""); show(); }).setNegativeButton("Cancel", null).show());
        footer();
        draw();
        loadPool();
        loadInvite();
        loadBoard();
    }

    private void toggle() {
        if (MinerService.state != MinerService.State.OFF) { MinerService.stop(this); clock.postDelayed(draw, 200); return; }
        if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) requestPermissions(new String[] {Manifest.permission.POST_NOTIFICATIONS}, 1);
        else askBackground();
        MinerService.start(this);
        clock.postDelayed(draw, 300);
    }

    @Override
    public void onRequestPermissionsResult(int code, String[] names, int[] results) { askBackground(); }

    /** Android stops the processor of a sleeping phone unless the person allows this, so ask at the first start. */
    private void askBackground() {
        if (prefs.askedBackground() || unrestricted()) return;
        prefs.askedBackground(true);
        new AlertDialog.Builder(this).setMessage("Allow the app to run in the background. Otherwise Android stops mining when the screen is off.").setPositiveButton("Allow", (d, w) -> allowBackground()).setNegativeButton("Not now", null).show();
    }
    private boolean unrestricted() { return ((PowerManager) getSystemService(POWER_SERVICE)).isIgnoringBatteryOptimizations(getPackageName()); }

    private int ticks;

    private void draw() {
        clock.removeCallbacks(draw);
        if (status == null) return;
        MinerService.State s = MinerService.state;
        boolean on = s != MinerService.State.OFF;
        status.setText(MinerService.title(s));
        status.setTextColor(s == MinerService.State.MINING ? GOOD : on ? WARN : SOFT);
        speed.setText(s == MinerService.State.MINING && MinerService.speed > 0 ? String.format(Locale.US, "%,.0f H/s", MinerService.speed) : on ? "Ready" : "Off");
        String h = "";
        switch (s) {
            case OFF: h = "Press start and leave it running."; break;
            case MINING: h = "You can close the app. It keeps mining."; break;
            case CONNECTING: h = MinerService.problem.isEmpty() ? "This takes a few seconds." : "It tries again by itself. Last problem: " + MinerService.problem; break;
            case NO_CHARGER: h = "Plug in the charger and it starts by itself."; break;
            case HOT: h = "The phone is warm. It goes on by itself at 37 °C."; break;
            case LOW: h = "It goes on by itself when the battery is at 20%."; break;
        }
        hint.setText(h);
        go.setText(on ? "Stop" : "Start mining");
        results.setText(String.format(Locale.US, "%,d", MinerService.accepted));
        Intent b = registerReceiver(null, new IntentFilter(Intent.ACTION_BATTERY_CHANGED));
        battery.setText(b == null ? "" : String.format(Locale.US, "%.1f °C", b.getIntExtra(BatteryManager.EXTRA_TEMPERATURE, 0) / 10.0));
        background.setVisibility(unrestricted() ? View.GONE : View.VISIBLE);
        if (++ticks % 30 == 0) loadPool();
        clock.postDelayed(draw, 2000);
    }

    private void loadPool() {
        Net.call(Net.POOL + "/accounting/miner/" + prefs.address(), null, d -> {
            if (status == null) return;
            earned.setText(d == null ? "Not available" : numn(d.optString("accountedAtomic")));
            sent.setText(d == null ? "Not available" : numn(d.optString("paidAtomic")));
        });
    }

    private void loadInvite() {
        Net.call(Net.SITE + "/ref-api/join", json("address", prefs.address(), "code", ""), d -> {
            if (status == null) return;
            if (d == null) { upline.setText("Not available"); levels.setText("Not available"); bonus.setText("Not available"); return; }
            link = Net.SITE + "/refer/?r=" + d.optString("code");
            upline.setText(d.isNull("upline") ? "Nobody" : d.optString("upline"));
            JSONArray f = d.optJSONArray("friends");
            if (f != null) levels.setText(f.optInt(0) + ", " + f.optInt(1) + ", " + f.optInt(2));
            bonus.setText(String.format(Locale.US, "%,.4f NUMN", d.optDouble("total", 0)));
        });
    }

    private void loadBoard() {
        Net.call(Net.SITE + "/ref-api/top", null, d -> {
            if (status == null) return;
            JSONArray a = d == null ? null : d.optJSONArray("inviters");
            if (a == null) { board.setText("The list isn't available right now."); return; }
            if (a.length() == 0) { board.setText("Nobody is on the list yet. The first friend who earns a mining reward puts their inviter here."); return; }
            StringBuilder b = new StringBuilder();
            for (int i = 0; i < Math.min(10, a.length()); i++) {
                JSONObject x = a.optJSONObject(i);
                int n = x.optInt("friends");
                b.append(i == 0 ? "" : "\n").append(i + 1).append(". ").append(x.optString("who")).append(", ").append(n).append(n == 1 ? " friend, " : " friends, ").append(String.format(Locale.US, "%,.2f NUMN", x.optDouble("bonus")));
            }
            board.setTextColor(INK);
            board.setText(b);
        });
    }

    private void allowBackground() {
        try { startActivity(new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, Uri.parse("package:" + getPackageName()))); }
        catch (ActivityNotFoundException e) { startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + getPackageName()))); }
    }

    @Override protected void onResume() { super.onResume(); if (status != null) { draw(); loadPool(); loadInvite(); } }
    @Override protected void onPause() { super.onPause(); clock.removeCallbacks(draw); }

    // Helpers

    private static JSONObject json(String k, String v, String k2, String v2) {
        try { return new JSONObject().put(k, v).put(k2, v2); } catch (JSONException e) { throw new IllegalStateException(e); }
    }

    /** 18 decimals down to four. */
    static String numn(String atomic) {
        try { return String.format(Locale.US, "%,.4f NUMN", new java.math.BigDecimal(atomic).movePointLeft(18).setScale(4, java.math.RoundingMode.DOWN)); } catch (NumberFormatException e) { return "Not available"; }
    }

    private static String cores(int n) { return n + (n == 1 ? " core" : " cores"); }
    private void say(String s, int color) { message.setText(s); message.setTextColor(color); }
    private void tell(String s) { new AlertDialog.Builder(this).setMessage(s).setPositiveButton("OK", null).show(); }

    private void open(String url) {
        try { startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url))); } catch (ActivityNotFoundException e) { tell("No browser found. Open " + url); }
    }

    private void paintPower() {
        for (int i = 0; i < 3; i++) { boolean on = prefs.power() == i; power[i].setBackground(shape(on ? GOLD : 0xFF0E0D18, on ? GOLD : LINE)); power[i].setTextColor(on ? DARK : INK); power[i].setSelected(on); }
    }

    private void footer() { text(page, "Independent community app by Digital Bloomco LLC, not run by the Numen team. Our pool keeps 0.75%. Not financial advice.", 14, SOFT, 20); }

    private int dp(int v) { return Math.round(v * getResources().getDisplayMetrics().density); }

    private GradientDrawable shape(int fill, int line) {
        GradientDrawable g = new GradientDrawable();
        g.setColor(fill);
        g.setCornerRadius(dp(12));
        g.setStroke(dp(1), line);
        return g;
    }

    private LinearLayout card(int top) {
        LinearLayout c = new LinearLayout(this);
        c.setOrientation(LinearLayout.VERTICAL);
        c.setBackground(shape(CARD, LINE));
        c.setPadding(dp(18), dp(16), dp(18), dp(18));
        LinearLayout.LayoutParams l = new LinearLayout.LayoutParams(-1, -2);
        l.topMargin = dp(top);
        page.addView(c, l);
        return c;
    }

    private TextView text(ViewGroup box, String s, int size, int color, int top) {
        TextView t = new TextView(this);
        t.setText(s);
        t.setTextSize(size);
        t.setTextColor(color);
        t.setLineSpacing(0, 1.12f);
        t.setPadding(0, dp(top), 0, 0);
        box.addView(t);
        return t;
    }

    private TextView row(LinearLayout box, String name) {
        LinearLayout r = new LinearLayout(this);
        TextView a = text(r, name, 16, SOFT, 0), b = text(r, "…", 16, INK, 0);
        a.setLayoutParams(new LinearLayout.LayoutParams(0, -2, 1));
        b.setGravity(Gravity.END);
        b.setTypeface(Typeface.DEFAULT_BOLD);
        r.setPadding(0, dp(7), 0, dp(7));
        box.addView(r);
        return b;
    }

    private EditText field(LinearLayout box, String hint) {
        EditText e = new EditText(this);
        e.setHint(hint);
        e.setTextSize(16);
        e.setTextColor(INK);
        e.setHintTextColor(0xFF7F7AA0);
        e.setBackground(shape(0xFF0E0D18, LINE));
        e.setPadding(dp(14), dp(12), dp(14), dp(12));
        e.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS | InputType.TYPE_TEXT_VARIATION_VISIBLE_PASSWORD);
        LinearLayout.LayoutParams l = new LinearLayout.LayoutParams(-1, -2);
        l.topMargin = dp(6);
        box.addView(e, l);
        return e;
    }

    private Button button(LinearLayout box, String s, int back, int front, int top) {
        Button b = new Button(this);
        b.setText(s);
        b.setAllCaps(false);
        b.setTextSize(17);
        b.setTextColor(front);
        b.setBackground(shape(back, back));
        LinearLayout.LayoutParams l = new LinearLayout.LayoutParams(-1, dp(54));
        l.topMargin = dp(top);
        box.addView(b, l);
        return b;
    }
}
