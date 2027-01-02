package us.digitalbloomco.miner;

/** The mining engine, see native/src. */
final class Native {
    static final boolean READY;
    static {
        boolean ok = true;
        try { System.loadLibrary("numnminer"); } catch (UnsatisfiedLinkError e) { ok = false; }
        READY = ok;
    }
    static native boolean valid(String address);
    static native void start(String pool, String user, int threads);
    static native void stop();
    /** connected|work values computed|accepted|refused|last problem, or empty when stopped. */
    static native String stats();
    private Native() { }
}
