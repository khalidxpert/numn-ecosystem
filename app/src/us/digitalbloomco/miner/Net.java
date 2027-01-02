package us.digitalbloomco.miner;

import android.os.Handler;
import android.os.Looper;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.json.JSONObject;

/** Small HTTPS calls to our own two sites. */
final class Net {
    static final String SITE = "https://numn.digitalbloomco.us", POOL = "https://numnpool.digitalbloomco.us/api";
    private static final ExecutorService WORK = Executors.newFixedThreadPool(2);
    private static final Handler MAIN = new Handler(Looper.getMainLooper());
    /** Called on the main thread. d is null when the call failed. */
    interface Done { void got(JSONObject d); }

    static void call(String url, JSONObject body, Done done) {
        WORK.execute(() -> {
            JSONObject d = null;
            try { d = run(url, body); } catch (Exception e) { /* the screen says so */ }
            JSONObject r = d;
            MAIN.post(() -> done.got(r));
        });
    }

    private static JSONObject run(String url, JSONObject body) throws Exception {
        HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
        try {
            c.setConnectTimeout(10000);
            c.setReadTimeout(15000);
            if (body != null) {
                byte[] b = body.toString().getBytes(StandardCharsets.UTF_8);
                c.setDoOutput(true);
                c.setRequestProperty("Content-Type", "application/json");
                c.setFixedLengthStreamingMode(b.length);
                c.getOutputStream().write(b);
            }
            if (c.getResponseCode() != 200) throw new IOException("HTTP " + c.getResponseCode());
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            try (InputStream in = c.getInputStream()) {
                byte[] buf = new byte[8192];
                for (int n; (n = in.read(buf)) > 0; ) { out.write(buf, 0, n); if (out.size() > 500000) throw new IOException("too big"); }
            }
            return new JSONObject(out.toString("UTF-8"));
        } finally { c.disconnect(); }
    }
    private Net() { }
}
