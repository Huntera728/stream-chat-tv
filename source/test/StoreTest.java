package tv.lynxs.streamchat;
import com.sun.net.httpserver.*; import java.io.*; import java.net.*; import java.nio.file.*; import java.util.*;
public class StoreTest {
  static int n; static void ok(boolean b, String m) { n++; if (!b) throw new AssertionError(m); }
  static Map<String, byte[]> site = new HashMap<>();
  static void offer(int v, String body, String extra) { site.put("app-" + v + ".html", body.getBytes()); site.put("update.txt", ("screen.version=" + v + "\nscreen.file=app-" + v + ".html\nscreen.sha256=" + UpdateStore.sha256(body.getBytes()) + "\nscreen.note=Bigger text\n" + extra).getBytes()); }
  public static void main(String[] a) throws Exception {
    HttpServer h = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
    h.createContext("/", x -> { byte[] b = site.get(x.getRequestURI().getPath().substring(1)); x.sendResponseHeaders(b == null ? 404 : 200, b == null ? -1 : b.length); if (b != null) x.getResponseBody().write(b); x.close(); });
    h.start(); String base = "http://127.0.0.1:" + h.getAddress().getPort() + "/";
    File d = Files.createTempDirectory("s").toFile(); UpdateStore s = new UpdateStore(d, 1, 1);
    ok(s.pick() == 1 && s.page(1) == null, "starts with its own screen"); ok(s.check("") == UpdateStore.OFF, "off without an address"); ok(s.check(base) == UpdateStore.ERROR, "nothing there yet");
    offer(1, "one", ""); ok(s.check(base) == UpdateStore.NONE, "same version");
    offer(2, "two", ""); ok(s.check(base) == UpdateStore.NEW, "gets version 2"); ok(s.pick() == 2 && "two".equals(s.page(2)), "uses it"); ok(s.isNew(2) && s.noteFor(2).equals("Bigger text"), "says what's new");
    s.starting(2); ok(s.booted(2), "first start"); ok(!s.booted(2), "second start"); ok(s.check(base) == UpdateStore.NONE, "nothing newer");
    s = new UpdateStore(d, 1, 1); ok(s.pick() == 2 && !s.isNew(2), "remembers after a restart");
    // a broken update goes back to the last good one, and isn't fetched again
    offer(3, "broken", ""); ok(s.check(base) == UpdateStore.NEW && s.pick() == 3, "gets version 3"); s.starting(3); s.failed(3); ok(s.pick() == 2, "back to 2"); ok(s.check(base) == UpdateStore.NONE, "doesn't take 3 again");
    // the TV was switched off twice while a new version was starting
    offer(4, "crashes", ""); ok(s.check(base) == UpdateStore.NEW, "4"); s.starting(4); s = new UpdateStore(d, 1, 1); ok(s.pick() == 4, "one more try"); s.starting(4); s = new UpdateStore(d, 1, 1); ok(s.pick() == 2, "gives up on 4");
    offer(5, "five", ""); ok(s.check(base) == UpdateStore.NEW && s.pick() == 5, "a fixed one still arrives"); s.starting(5); s.booted(5); ok(!new File(d, "app-2.html").exists(), "old ones are cleared");
    // damaged download or file
    offer(6, "six", ""); site.put("app-6.html", "sixx".getBytes()); ok(s.check(base) == UpdateStore.ERROR && s.pick() == 5, "a damaged download is refused");
    Files.write(new File(d, "app-5.html").toPath(), "hacked".getBytes()); ok(s.pick() == 1, "a changed file isn't used");
    // needs a newer app
    offer(7, "seven", "screen.needs=2\n"); ok(s.check(base) == UpdateStore.NONE, "waits for a newer app");
    byte[] apk = "apk".getBytes(); site.put("a.apk", apk); offer(7, "seven", "screen.needs=2\napp.version=2\napp.file=a.apk\napp.sha256=" + UpdateStore.sha256(apk) + "\n"); ok(s.check(base) == UpdateStore.SHELL && s.shellFile.length() == 3, "offers the bigger update");
    s = new UpdateStore(d, 2, 8); ok(s.pick() == 8, "a newer installed app wins"); ok(new UpdateStore(d, 2, 8).check("http://127.0.0.1:1/") == UpdateStore.ERROR, "no internet is not a crash");
    Files.write(new File(d, "state.txt").toPath(), new byte[]{0, 1, 2, '\\', 'u', 'z'}); ok(new UpdateStore(d, 1, 1).pick() == 1, "a damaged settings file is not a crash");
    h.stop(0); System.out.println(n + " update checks passed");
  }
}
