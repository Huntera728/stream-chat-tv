package tv.lynxs.streamchat;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.StringReader;
import java.net.HttpURLConnection;
import java.net.URL;
import java.security.MessageDigest;
import java.util.Properties;

/**
 * Keeps downloaded versions of the app's screen, checks for new ones, and goes back to the
 * last good one if a new one doesn't start. Has no Android in it, so it can be tested on its own.
 */
final class UpdateStore {
    static final int NONE = 0, NEW = 1, ERROR = 2, SHELL = 3, OFF = 4;

    private final File dir;
    private final int shell;      // version of the installed app
    private final int bundled;    // version of the screen that came with it
    private final Properties state = new Properties();
    String note = "";
    File shellFile;

    UpdateStore(File dir, int shell, int bundled) {
        this.dir = dir;
        this.shell = shell;
        this.bundled = bundled;
        dir.mkdirs();
        File f = new File(dir, "state.txt");
        if (f.isFile()) {
            try (InputStream in = new FileInputStream(f)) {
                state.load(in);
            } catch (Exception e) {
                state.clear();
            }
        }
    }

    private int num(String key) {
        return parse(state.getProperty(key));
    }

    private static int parse(String s) {
        try {
            return s == null ? 0 : Integer.parseInt(s.trim());
        } catch (NumberFormatException e) {
            return 0;
        }
    }

    private void save() {
        File tmp = new File(dir, "state.tmp"), f = new File(dir, "state.txt");
        try (FileOutputStream out = new FileOutputStream(tmp)) {
            state.store(out, null);
        } catch (IOException e) {
            return;
        }
        if (!tmp.renameTo(f)) {
            f.delete();
            tmp.renameTo(f);
        }
    }

    private File file(int version) {
        return new File(dir, "app-" + version + ".html");
    }

    private boolean isBad(int version) {
        return (" " + state.getProperty("bad", "") + " ").contains(" " + version + " ");
    }

    private boolean usable(int version) {
        if (version <= bundled || isBad(version) || !file(version).isFile()) return false;
        try {
            return sha256(read(file(version))).equals(state.getProperty("sha." + version));
        } catch (IOException e) {
            return false;
        }
    }

    /** The version to show now: a downloaded one if it's newer and works, else the one that came with the app. */
    synchronized int pick() {
        int newest = num("newest");
        // Two starts in a row that never finished means that version doesn't work here.
        if (newest > 0 && num("trying") == newest && num("tries") >= 2) failed(newest);
        if (usable(newest)) return newest;
        int good = num("good");
        return usable(good) ? good : bundled;
    }

    /** The page for a downloaded version, or null when it's the one that came with the app. */
    synchronized String page(int version) {
        if (version == bundled) return null;
        try {
            return new String(read(file(version)), "UTF-8");
        } catch (IOException e) {
            return null;
        }
    }

    synchronized void starting(int version) {
        if (version == bundled) return;
        state.setProperty("tries", String.valueOf(num("trying") == version ? num("tries") + 1 : 1));
        state.setProperty("trying", String.valueOf(version));
        save();
    }

    /** Called once the screen says it's up. Returns true the first time a new version starts. */
    synchronized boolean booted(int version) {
        boolean first = version != bundled && num("good") != version;
        state.remove("trying");
        state.remove("tries");
        if (version != bundled) {
            state.setProperty("good", String.valueOf(version));
            File[] all = dir.listFiles();
            if (all != null) for (File f : all) {
                String n = f.getName();
                if (n.startsWith("app-") && !n.equals("app-" + version + ".html")) f.delete();
            }
        }
        save();
        return first;
    }

    /** True until a downloaded version has started properly once. */
    synchronized boolean isNew(int version) {
        return version != bundled && num("good") != version;
    }

    synchronized void failed(int version) {
        if (version == bundled) return;
        if (!isBad(version)) state.setProperty("bad", (state.getProperty("bad", "") + " " + version).trim());
        state.remove("trying");
        state.remove("tries");
        save();
    }

    String noteFor(int version) {
        return state.getProperty("note." + version, "");
    }

    /** Looks for something newer at base + "update.txt" and downloads it. */
    int check(String base) {
        if (base == null || base.isEmpty()) return OFF;
        try {
            Properties m = new Properties();
            m.load(new StringReader(new String(fetch(base + "update.txt?t=" + System.currentTimeMillis() / 60000, 20000), "UTF-8")));
            int needShell = parse(m.getProperty("app.version"));
            if (needShell > shell) {
                String name = m.getProperty("app.file", ""), sum = m.getProperty("app.sha256", "");
                File f = new File(dir, "shell-" + needShell + ".apk");
                if (!f.isFile() || !sha256(read(f)).equals(sum)) {
                    byte[] b = fetch(base + name, 60000);
                    if (!sha256(b).equals(sum)) return ERROR;
                    write(f, b);
                }
                shellFile = f;
                note = m.getProperty("app.note", "");
                return SHELL;
            }
            int v = parse(m.getProperty("screen.version"));
            synchronized (this) {
                if (v <= pick() || isBad(v) || parse(m.getProperty("screen.needs")) > shell) return NONE;
            }
            byte[] b = fetch(base + m.getProperty("screen.file", ""), 60000);
            String sum = sha256(b);
            if (!sum.equals(m.getProperty("screen.sha256"))) return ERROR;
            write(file(v), b);
            synchronized (this) {
                state.setProperty("sha." + v, sum);
                state.setProperty("note." + v, m.getProperty("screen.note", ""));
                state.setProperty("newest", String.valueOf(v));
                save();
            }
            return NEW;
        } catch (Exception e) {
            return ERROR;
        }
    }

    private void write(File to, byte[] b) throws IOException {
        File tmp = new File(dir, "download.tmp");
        try (FileOutputStream out = new FileOutputStream(tmp)) {
            out.write(b);
        }
        to.delete();
        if (!tmp.renameTo(to)) throw new IOException("couldn't save");
    }

    static byte[] read(File f) throws IOException {
        try (InputStream in = new FileInputStream(f)) {
            return all(in);
        }
    }

    static byte[] all(InputStream in) throws IOException {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        byte[] buf = new byte[16384];
        for (int n; (n = in.read(buf)) > 0; ) {
            out.write(buf, 0, n);
            if (out.size() > 30000000) throw new IOException("too big");
        }
        return out.toByteArray();
    }

    private static byte[] fetch(String url, int timeout) throws IOException {
        HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
        c.setConnectTimeout(15000);
        c.setReadTimeout(timeout);
        c.setUseCaches(false);
        try {
            if (c.getResponseCode() != 200) throw new IOException("HTTP " + c.getResponseCode());
            try (InputStream in = c.getInputStream()) {
                return all(in);
            }
        } finally {
            c.disconnect();
        }
    }

    static String sha256(byte[] b) {
        try {
            StringBuilder s = new StringBuilder();
            for (byte x : MessageDigest.getInstance("SHA-256").digest(b)) {
                s.append(Character.forDigit((x >> 4) & 15, 16)).append(Character.forDigit(x & 15, 16));
            }
            return s.toString();
        } catch (Exception e) {
            return "";
        }
    }
}
