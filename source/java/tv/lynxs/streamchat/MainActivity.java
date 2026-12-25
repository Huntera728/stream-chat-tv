package tv.lynxs.streamchat;

import android.app.Activity;
import android.app.AlertDialog;
import android.app.PendingIntent;
import android.content.DialogInterface;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageInstaller;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;
import android.text.InputType;
import android.util.Log;
import android.view.KeyEvent;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowManager;
import android.view.inputmethod.EditorInfo;
import android.webkit.ConsoleMessage;
import android.webkit.JavascriptInterface;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.EditText;
import android.widget.FrameLayout;
import android.widget.TextView;

import java.io.ByteArrayInputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.util.HashMap;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import org.json.JSONObject;

/**
 * The Android part of Stream Chat. It shows one page, passes the remote's buttons to it, and gives it
 * hidden web pages, a keyboard, saved settings and updates. Everything you see lives in that page, so
 * nearly every change can arrive over the internet without installing the app again.
 */
public final class MainActivity extends Activity {
    private static final String TAG = "StreamChat";
    private static final String HOME = "https://streamchat.invalid/";
    private static final int BACK_COLOR = 0xFF07070D;
    private static final long CHECK_EVERY = 5 * 60 * 1000L;

    private final Handler ui = new Handler(Looper.getMainLooper());
    private final Map<String, WebView> sides = new HashMap<String, WebView>();
    private FrameLayout root, sideBox;
    private WebView page;
    private SharedPreferences prefs;
    private UpdateStore store;
    private int shell, version, bundled;
    private boolean up, justUpdated, checking, installing;
    private String desktopAgent;

    @Override
    protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        root = new FrameLayout(this);
        root.setBackgroundColor(BACK_COLOR);
        setContentView(root);
        prefs = getSharedPreferences("app", MODE_PRIVATE);
        shell = getResources().getInteger(R.integer.app_version);
        bundled = getResources().getInteger(R.integer.screen_version);
        store = new UpdateStore(new File(getFilesDir(), "screens"), shell, bundled);
        try {
            sideBox = new FrameLayout(this);
            sideBox.setFocusable(false);
            sideBox.setDescendantFocusability(ViewGroup.FOCUS_BLOCK_DESCENDANTS);
            sideBox.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS);
            root.addView(sideBox, new FrameLayout.LayoutParams(-1, -1));
            desktopAgent = desktopAgent(WebSettings.getDefaultUserAgent(this));
            showPage();
        } catch (Throwable t) {
            Log.e(TAG, "couldn't start", t);
            sayProblem("Stream Chat couldn't start because this TV's web component isn't working.\n\n"
                    + "Update \"Android System WebView\" in the Play Store, then open Stream Chat again.");
            return;
        }
        ui.postDelayed(checker, 4000);
    }

    private void sayProblem(String text) {
        root.removeAllViews();
        TextView t = new TextView(this);
        t.setText(text);
        t.setTextColor(0xFFF3F2F7);
        t.setTextSize(22);
        t.setPadding(96, 96, 96, 96);
        root.addView(t);
    }

    /* ---- the page you see ---- */

    private void showPage() throws Exception {
        if (page != null) {
            root.removeView(page);
            page.destroy();
        }
        closeSides();
        up = false;
        version = store.pick();
        store.starting(version);
        String html = store.page(version);
        if (html == null) {
            version = bundled;
            InputStream in = getAssets().open("app.html");
            try {
                html = new String(UpdateStore.all(in), "UTF-8");
            } finally {
                in.close();
            }
        }
        page = new WebView(this);
        page.setBackgroundColor(BACK_COLOR);
        page.setVerticalScrollBarEnabled(false);
        page.setHorizontalScrollBarEnabled(false);
        WebSettings s = page.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setTextZoom(100);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        page.addJavascriptInterface(new Bridge(), "Native");
        page.setWebChromeClient(new Console());
        page.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
                return true;                      // this page never goes anywhere else
            }

            @Override
            public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail d) {
                recreate();
                return true;
            }
        });
        root.addView(page, new FrameLayout.LayoutParams(-1, -1));
        page.requestFocus();
        page.loadDataWithBaseURL(HOME, html, "text/html", "utf-8", null);
        final int trying = version;
        if (trying != bundled) ui.postDelayed(new Runnable() {
            @Override
            public void run() {
                if (up || version != trying || isFinishing()) return;
                Log.w(TAG, "screen " + trying + " didn't start, going back");
                store.failed(trying);
                reload();
            }
        }, 20000);
    }

    private void reload() {
        try {
            showPage();
        } catch (Exception e) {
            Log.e(TAG, "reload", e);
        }
    }

    private void js(String code) {
        if (page != null) page.evaluateJavascript("window.App&&(" + code + ")", null);
    }

    private static String q(String s) {
        // JSON quoting, plus the two line breaks that JSON allows and older scripts don't.
        return s == null ? "null" : JSONObject.quote(s).replace("\u2028", "\\u2028").replace("\u2029", "\\u2029");
    }

    /* ---- the remote ---- */

    private static String name(int code) {
        switch (code) {
            case KeyEvent.KEYCODE_DPAD_UP: return "up";
            case KeyEvent.KEYCODE_DPAD_DOWN: return "down";
            case KeyEvent.KEYCODE_DPAD_LEFT: return "left";
            case KeyEvent.KEYCODE_DPAD_RIGHT: return "right";
            case KeyEvent.KEYCODE_DPAD_CENTER:
            case KeyEvent.KEYCODE_ENTER:
            case KeyEvent.KEYCODE_NUMPAD_ENTER:
            case KeyEvent.KEYCODE_BUTTON_A: return "ok";
            case KeyEvent.KEYCODE_BACK:
            case KeyEvent.KEYCODE_ESCAPE:
            case KeyEvent.KEYCODE_BUTTON_B: return "back";
            case KeyEvent.KEYCODE_MENU: return "menu";
            default: return null;
        }
    }

    @Override
    public boolean dispatchKeyEvent(KeyEvent e) {
        String k = name(e.getKeyCode());
        if (k == null) return super.dispatchKeyEvent(e);
        if (e.getAction() == KeyEvent.ACTION_DOWN) {
            boolean arrow = k.equals("up") || k.equals("down") || k.equals("left") || k.equals("right");
            if (k.equals("back")) {
                if (e.getRepeatCount() == 0) back();
            } else if (arrow || e.getRepeatCount() == 0) js("App.key('" + k + "')");
        }
        return true;
    }

    private void back() {
        if (page == null || !up) {
            finish();
            return;
        }
        final boolean[] answered = {false};
        page.evaluateJavascript("window.App?App.key('back'):false", new ValueCallback<String>() {
            @Override
            public void onReceiveValue(String v) {
                if (answered[0]) return;
                answered[0] = true;
                if (!"true".equals(v)) finish();
            }
        });
        ui.postDelayed(new Runnable() {
            @Override
            public void run() {
                if (answered[0]) return;
                answered[0] = true;
                finish();
            }
        }, 1000);
    }

    /* ---- hidden pages, one per site ---- */

    private static String desktopAgent(String own) {
        Matcher m = Pattern.compile("Chrome/([\\d.]+)").matcher(own == null ? "" : own);
        return "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/"
                + (m.find() ? m.group(1) : "120.0.0.0") + " Safari/537.36";
    }

    private void openSide(final String name, String url, final String code, String skip) {
        closeSide(name);
        if (!url.startsWith("https://")) return;
        final Pattern skipThese = skip == null || skip.isEmpty() ? null : Pattern.compile(skip);
        final WebView w = new WebView(this);
        w.setFocusable(false);
        w.setFocusableInTouchMode(false);
        w.setBackgroundColor(BACK_COLOR);
        WebSettings s = w.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setUserAgentString(desktopAgent);
        s.setBlockNetworkImage(true);
        s.setMediaPlaybackRequiresUserGesture(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        w.addJavascriptInterface(new SidePort(name, w), "StreamChatSide");
        w.setWebChromeClient(new Console());
        w.setWebViewClient(new WebViewClient() {
            private boolean broken;

            @Override
            public void onPageFinished(WebView v, String at) {
                if (!broken && sides.get(name) == w) w.evaluateJavascript(code, null);
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
                return !"https".equals(r.getUrl().getScheme());     // no app links or stores
            }

            @Override
            public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) {
                if (skipThese == null || r.isForMainFrame() || !skipThese.matcher(r.getUrl().toString()).find()) return null;
                return new WebResourceResponse("text/plain", "utf-8", 404, "Skipped", new HashMap<String, String>(), new ByteArrayInputStream(new byte[0]));
            }

            @Override
            public void onReceivedHttpError(WebView v, WebResourceRequest r, WebResourceResponse e) {
                // 403 and 503 can be a site's automatic browser check, which reloads by itself.
                if (r.isForMainFrame() && e.getStatusCode() != 403 && e.getStatusCode() != 503) problem(e.getStatusCode());
            }

            @Override
            public void onReceivedError(WebView v, WebResourceRequest r, WebResourceError e) {
                if (r.isForMainFrame()) problem(e.getErrorCode());
            }

            @Override
            public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail d) {
                recreate();
                return true;
            }

            private void problem(int status) {
                broken = true;
                if (sides.get(name) == w) js("App.sideError(" + q(name) + "," + status + ")");
            }
        });
        sides.put(name, w);
        float px = getResources().getDisplayMetrics().density;
        // It sits underneath the main page, which covers it. A page that's switched to invisible would be paused.
        sideBox.addView(w, new FrameLayout.LayoutParams((int) (640 * px), (int) (480 * px)));
        w.loadUrl(url);
    }

    private void closeSide(String name) {
        WebView w = sides.remove(name);
        if (w == null) return;
        sideBox.removeView(w);
        w.stopLoading();
        w.destroy();
    }

    private void closeSides() {
        for (String n : sides.keySet().toArray(new String[0])) closeSide(n);
    }

    /** What a hidden page can do: hand over a line of text, and nothing else. */
    private final class SidePort {
        private final String name;
        private final WebView from;

        SidePort(String name, WebView from) {
            this.name = name;
            this.from = from;
        }

        @JavascriptInterface
        public void post(final String json) {
            if (json == null || json.length() > 200000) return;
            ui.post(new Runnable() {
                @Override
                public void run() {
                    if (sides.get(name) == from) js("App.side(" + q(name) + "," + q(json) + ")");
                }
            });
        }
    }

    private static final class Console extends WebChromeClient {
        @Override
        public boolean onConsoleMessage(ConsoleMessage m) {
            if (m.messageLevel() == ConsoleMessage.MessageLevel.ERROR) Log.w(TAG, m.message());
            return true;
        }
    }

    /* ---- what the main page can ask for ---- */

    private final class Bridge {
        @JavascriptInterface
        public String info() {
            JSONObject o = new JSONObject();
            try {
                o.put("shell", shell);
                o.put("screen", version);
                o.put("android", Build.VERSION.SDK_INT);
                o.put("address", address());
                o.put("updated", version != bundled && store.isNew(version));
                o.put("note", store.noteFor(version));
            } catch (Exception e) {
                Log.w(TAG, "info", e);
            }
            return o.toString();
        }

        @JavascriptInterface
        public void booted(final int v) {
            ui.post(new Runnable() {
                @Override
                public void run() {
                    if (v != version) return;
                    up = true;
                    store.booted(v);
                }
            });
        }

        @JavascriptInterface
        public String load(String key) {
            return prefs.getString(key, "");
        }

        @JavascriptInterface
        public void save(String key, String value) {
            prefs.edit().putString(key, value).apply();
        }

        @JavascriptInterface
        public void sideOpen(final String name, final String url, final String code, final String skip) {
            ui.post(new Runnable() {
                @Override
                public void run() {
                    try {
                        openSide(name, url, code, skip);
                    } catch (Throwable t) {
                        Log.e(TAG, "side " + name, t);
                        js("App.sideError(" + q(name) + ",-1)");
                    }
                }
            });
        }

        @JavascriptInterface
        public void sideClose(final String name) {
            ui.post(new Runnable() {
                @Override
                public void run() {
                    closeSide(name);
                }
            });
        }

        @JavascriptInterface
        public void askText(final String id, final String title, final String value) {
            ui.post(new Runnable() {
                @Override
                public void run() {
                    ask(id, title, value);
                }
            });
        }

        @JavascriptInterface
        public void checkUpdate() {
            ui.post(new Runnable() {
                @Override
                public void run() {
                    check(true);
                }
            });
        }

        @JavascriptInterface
        public void installShell() {
            ui.post(new Runnable() {
                @Override
                public void run() {
                    installApp();
                }
            });
        }
    }

    private void ask(final String id, String title, String value) {
        if (isFinishing()) return;
        final EditText t = new EditText(this);
        t.setSingleLine(true);
        t.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS | InputType.TYPE_TEXT_VARIATION_VISIBLE_PASSWORD);
        t.setImeOptions(EditorInfo.IME_ACTION_DONE);
        t.setText(value);
        t.setSelection(t.getText().length());
        AlertDialog d = new AlertDialog.Builder(this).setTitle(title).setView(t)
                .setPositiveButton("Save", new DialogInterface.OnClickListener() {
                    @Override
                    public void onClick(DialogInterface x, int w) {
                        js("App.text(" + q(id) + "," + q(t.getText().toString()) + ")");
                    }
                })
                .setNegativeButton("Cancel", null).create();
        if (d.getWindow() != null) d.getWindow().setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_STATE_VISIBLE);
        d.show();
        t.requestFocus();
    }

    /* ---- updates ---- */

    private final Runnable checker = new Runnable() {
        @Override
        public void run() {
            check(false);
            ui.postDelayed(this, CHECK_EVERY);
        }
    };

    private String address() {
        String built = getString(R.string.update_address);
        return built.isEmpty() ? prefs.getString("address", "") : built;
    }

    private void check(final boolean asked) {
        if (checking) return;
        checking = true;
        final String base = address();
        new Thread(new Runnable() {
            @Override
            public void run() {
                final int r = store.check(base);
                ui.post(new Runnable() {
                    @Override
                    public void run() {
                        checking = false;
                        if (isFinishing()) return;
                        if (r == UpdateStore.SHELL) js("App.update({s:'shell',note:" + q(store.note) + "})");
                        else if (asked || r == UpdateStore.NEW) {
                            js("App.update({s:'" + (r == UpdateStore.NEW ? "new" : r == UpdateStore.NONE ? "none" : r == UpdateStore.OFF ? "off" : "error") + "'})");
                        }
                        if (r == UpdateStore.NEW) ui.postDelayed(new Runnable() {
                            @Override
                            public void run() {
                                if (!isFinishing()) reload();
                            }
                        }, 1500);
                    }
                });
            }
        }).start();
    }

    /** Only for changes to this Android part. The TV asks once if Stream Chat may update itself. */
    private void installApp() {
        File apk = store.shellFile;
        if (apk == null || installing) return;
        try {
            if (Build.VERSION.SDK_INT >= 26 && !getPackageManager().canRequestPackageInstalls()) {
                try {
                    startActivity(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + getPackageName())));
                } catch (Exception e) {
                    startActivity(new Intent(Settings.ACTION_SETTINGS));
                }
                return;
            }
            installing = true;
            PackageInstaller pi = getPackageManager().getPackageInstaller();
            PackageInstaller.SessionParams p = new PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL);
            p.setAppPackageName(getPackageName());
            if (Build.VERSION.SDK_INT >= 31) p.setRequireUserAction(PackageInstaller.SessionParams.USER_ACTION_NOT_REQUIRED);
            int id = pi.createSession(p);
            PackageInstaller.Session s = pi.openSession(id);
            try {
                OutputStream out = s.openWrite("app", 0, apk.length());
                InputStream in = new FileInputStream(apk);
                byte[] buf = new byte[65536];
                for (int n; (n = in.read(buf)) > 0; ) out.write(buf, 0, n);
                in.close();
                s.fsync(out);
                out.close();
                int flags = PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= 31 ? PendingIntent.FLAG_MUTABLE : 0);
                s.commit(PendingIntent.getBroadcast(this, id, new Intent(this, InstallReceiver.class), flags).getIntentSender());
            } finally {
                s.close();
            }
        } catch (Exception e) {
            Log.e(TAG, "install", e);
            js("App.update({s:'error'})");
        } finally {
            installing = false;
        }
    }

    /* ---- coming and going ---- */

    @Override
    protected void onStart() {
        super.onStart();
        if (page != null) {
            page.onResume();
            js("App.wake()");
        }
    }

    @Override
    protected void onStop() {
        super.onStop();
        if (page != null) {
            js("App.sleep()");
            page.onPause();
        }
    }

    @Override
    protected void onDestroy() {
        ui.removeCallbacksAndMessages(null);
        closeSides();
        if (page != null) {
            root.removeView(page);
            page.destroy();
            page = null;
        }
        super.onDestroy();
    }
}
