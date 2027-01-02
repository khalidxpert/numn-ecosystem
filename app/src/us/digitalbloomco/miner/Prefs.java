package us.digitalbloomco.miner;

import android.content.Context;
import android.content.SharedPreferences;

/** What the app remembers. Only a public address, never a key. */
final class Prefs {
    private final SharedPreferences p;
    Prefs(Context c) { p = c.getSharedPreferences("miner", Context.MODE_PRIVATE); }
    String address() { return p.getString("address", ""); }
    void address(String a) { p.edit().putString("address", a).apply(); }
    /** 0 light, 1 normal, 2 full. */
    int power() { return p.getInt("power", 1); }
    void power(int v) { p.edit().putInt("power", v).apply(); }
    /** Mine without the charger too. */
    boolean battery() { return p.getBoolean("battery", true); }
    void battery(boolean v) { p.edit().putBoolean("battery", v).apply(); }
    boolean askedBackground() { return p.getBoolean("askedBackground", false); }
    void askedBackground(boolean v) { p.edit().putBoolean("askedBackground", v).apply(); }
    boolean wanted() { return p.getBoolean("wanted", false); }
    void wanted(boolean v) { p.edit().putBoolean("wanted", v).apply(); }
    String invite() { return p.getString("invite", ""); }
    void invite(String v) { p.edit().putString("invite", v).apply(); }
    static int threads(int power) {
        int n = Math.max(1, Runtime.getRuntime().availableProcessors());
        return power == 2 ? n : Math.max(1, power == 1 ? n / 2 : n / 4);
    }
}
