package com.vilagabi.app;

import android.app.Activity;
import android.content.Intent;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.net.Uri;
import android.os.Bundle;
import android.view.View;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import androidx.webkit.WebViewAssetLoader;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.regex.Pattern;

// O jogo vai dentro do APK e roda sem internet.
// Atualização: o jogo pede para baixar os arquivos novos do GitHub; eles ficam guardados no tablet
// e passam a ser usados no lugar dos que vieram dentro do APK.
public class MainActivity extends Activity {
    private static final String HOST = "appassets.androidplatform.net";
    private static final String PREFIX = "/assets/www/";
    private static final String RAW = "https://raw.githubusercontent.com/fepela/RobloxGabi/";
    private static final Pattern SAFE_REF = Pattern.compile("^[0-9a-f]{40}$|^claude/[A-Za-z0-9._-]+$");
    private static final Pattern SAFE_FILE = Pattern.compile("^(?!.*\\.\\.)[A-Za-z0-9_.-]+(/[A-Za-z0-9_.-]+)*$");

    private WebView web;
    private File wwwDir;
    private volatile boolean updating = false;
    private ValueCallback<Uri[]> fileCb; // escolher a foto da tela inicial na galeria

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON | WindowManager.LayoutParams.FLAG_FULLSCREEN);
        wwwDir = new File(getFilesDir(), "www");
        dropOldDownload();

        web = new WebView(this);
        web.setBackgroundColor(0xFF3A7BFF);
        setContentView(web);

        final WebViewAssetLoader loader = new WebViewAssetLoader.Builder()
                .setDomain(HOST)
                .addPathHandler("/assets/", new WebViewAssetLoader.AssetsPathHandler(this))
                .build();
        web.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                Uri u = request.getUrl();
                if (HOST.equals(u.getHost()) && u.getPath() != null && u.getPath().startsWith(PREFIX)) {
                    WebResourceResponse r = fromDownload(u.getPath().substring(PREFIX.length()));
                    if (r != null) return r;
                }
                return loader.shouldInterceptRequest(u);
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                return !HOST.equals(request.getUrl().getHost()); // nada de sair do jogo para a internet
            }
        });

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setSupportZoom(false);
        s.setBuiltInZoomControls(false);
        s.setCacheMode(WebSettings.LOAD_NO_CACHE);
        web.addJavascriptInterface(new Bridge(), "VilaApp");
        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> cb, FileChooserParams params) {
                if (fileCb != null) fileCb.onReceiveValue(null);
                fileCb = cb;
                try {
                    startActivityForResult(params.createIntent(), 77);
                } catch (Exception e) {
                    fileCb = null;
                    return false;
                }
                return true;
            }
        });

        web.loadUrl("https://" + HOST + PREFIX + "index.html");
        hideBars();
    }

    // ---- arquivos baixados (versão nova) ----
    private WebResourceResponse fromDownload(String rel) {
        try {
            if (!SAFE_FILE.matcher(rel).matches()) return null;
            File f = new File(wwwDir, rel);
            if (!f.isFile()) return null;
            return new WebResourceResponse(mime(rel), "utf-8", new FileInputStream(f));
        } catch (Exception e) {
            return null;
        }
    }

    private static String mime(String p) {
        if (p.endsWith(".html")) return "text/html";
        if (p.endsWith(".js")) return "text/javascript";
        if (p.endsWith(".css")) return "text/css";
        if (p.endsWith(".json")) return "application/json";
        if (p.endsWith(".png")) return "image/png";
        if (p.endsWith(".svg")) return "image/svg+xml";
        return "text/plain";
    }

    private static int versionOf(InputStream in) {
        try {
            ByteArrayOutputStream b = new ByteArrayOutputStream();
            byte[] buf = new byte[4096];
            int n;
            while ((n = in.read(buf)) > 0) b.write(buf, 0, n);
            in.close();
            return new JSONObject(new String(b.toByteArray(), StandardCharsets.UTF_8)).optInt("v", 0);
        } catch (Exception e) {
            return 0;
        }
    }

    // Se o APK instalado já é mais novo que o download guardado, usa o do APK.
    private void dropOldDownload() {
        try {
            File vf = new File(wwwDir, "version.json");
            if (!vf.isFile()) return;
            int down = versionOf(new FileInputStream(vf));
            int inApk = versionOf(getAssets().open("www/version.json"));
            if (inApk >= down) deleteTree(wwwDir);
        } catch (Exception e) {
            // sem version.json no APK: mantém o download
        }
    }

    private static void deleteTree(File f) {
        File[] kids = f.listFiles();
        if (kids != null) for (File k : kids) deleteTree(k);
        f.delete();
    }

    private void js(final String code) {
        runOnUiThread(() -> web.evaluateJavascript(code, null));
    }

    private class Bridge {
        @JavascriptInterface
        public void update(final String ref, final String filesJson) {
            if (updating) return;
            updating = true;
            new Thread(() -> {
                boolean ok = false;
                File tmp = new File(getFilesDir(), "www_new");
                try {
                    if (!SAFE_REF.matcher(ref).matches()) throw new Exception("ref");
                    JSONArray files = new JSONArray(filesJson);
                    if (files.length() == 0) throw new Exception("lista vazia");
                    deleteTree(tmp);
                    for (int i = 0; i < files.length(); i++) {
                        String rel = files.getString(i);
                        if (!SAFE_FILE.matcher(rel).matches()) throw new Exception("arquivo " + rel);
                        download(RAW + ref + "/" + rel, new File(tmp, rel));
                        js("window.vilaUpdateProgress && vilaUpdateProgress(" + (i + 1) + "," + files.length() + ")");
                    }
                    if (!new File(tmp, "index.html").isFile() || !new File(tmp, "game.js").isFile()) throw new Exception("incompleto");
                    deleteTree(wwwDir);
                    ok = tmp.renameTo(wwwDir);
                } catch (Exception e) {
                    deleteTree(tmp);
                }
                updating = false;
                js("window.vilaUpdateDone && vilaUpdateDone(" + ok + ")");
            }).start();
        }
    }

    private static void download(String url, File out) throws Exception {
        HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
        c.setConnectTimeout(15000);
        c.setReadTimeout(30000);
        c.setUseCaches(false);
        if (c.getResponseCode() != 200) throw new Exception("HTTP " + c.getResponseCode());
        File dir = out.getParentFile();
        if (dir != null) dir.mkdirs();
        try (InputStream in = c.getInputStream(); OutputStream o = new FileOutputStream(out)) {
            byte[] buf = new byte[16384];
            int n;
            while ((n = in.read(buf)) > 0) o.write(buf, 0, n);
        } finally {
            c.disconnect();
        }
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        if (requestCode == 77 && fileCb != null) {
            fileCb.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(resultCode, data));
            fileCb = null;
            return;
        }
        super.onActivityResult(requestCode, resultCode, data);
    }

    // ---- tela cheia ----
    private void hideBars() {
        getWindow().getDecorView().setSystemUiVisibility(
                View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                        | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                        | View.SYSTEM_UI_FLAG_FULLSCREEN
                        | View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                        | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                        | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN);
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) hideBars();
    }

    @Override
    protected void onResume() {
        super.onResume();
        web.onResume();
        web.resumeTimers();
        hideBars();
    }

    @Override
    protected void onPause() {
        web.onPause();
        web.pauseTimers();
        super.onPause();
    }

    @Override
    public void onBackPressed() {
        // o botão "voltar" não fecha o jogo sem querer
    }
}
