package my.anq.fourgame;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.view.View;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.ImageView;

/** Shows the 4Game web app full screen. Links to other places, such as WhatsApp, open outside. */
public class MainActivity extends Activity {
    private static final String SITE = "https://4game-puce.vercel.app/";
    private static final int PICK_FILE = 1;
    private static final String OFFLINE =
        "<meta name=viewport content='width=device-width'><body style='font:18px sans-serif;background:#0d3b2e;"
        + "color:#fff;text-align:center;padding:40vh 24px 0'><p>Tiada internet. Sambung dan cuba lagi.</p>"
        + "<p>No internet. Connect and try again.</p><p><a style='color:#ffd23f' href='" + SITE + "'>Cuba lagi / Try again</a></p>";

    private WebView web;
    private View opening;
    private long openedAt;
    private ValueCallback<Uri[]> picked;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        web = new WebView(this);
        FrameLayout screen = new FrameLayout(this);
        screen.addView(web);
        setContentView(screen);
        if (state == null) showOpening(screen);
        WebSettings settings = web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        web.setWebViewClient(new Pages());
        web.setWebChromeClient(new FilePicker());
        if (state == null || web.restoreState(state) == null) web.loadUrl(SITE);
    }

    /** The 4Game and A.N.Q marks, until the first page is ready, and for at least 1.2 seconds. */
    private void showOpening(FrameLayout screen) {
        ImageView image = new ImageView(this);
        image.setImageResource(R.drawable.opening);
        image.setScaleType(ImageView.ScaleType.CENTER_INSIDE);
        image.setBackgroundColor(getResources().getColor(R.color.pine));
        image.setContentDescription("4Game, A.N.Q Enterprise");
        opening = image;
        openedAt = System.currentTimeMillis();
        screen.addView(image);
        image.postDelayed(hideOpening, 10000);
    }

    private final Runnable hideOpening = new Runnable() {
        @Override
        public void run() {
            if (opening != null) opening.setVisibility(View.GONE);
            opening = null;
        }
    };

    @Override
    protected void onSaveInstanceState(Bundle state) {
        super.onSaveInstanceState(state);
        web.saveState(state);
    }

    @Override
    public void onBackPressed() {
        if (web.canGoBack()) web.goBack();
        else super.onBackPressed();
    }

    @Override
    protected void onActivityResult(int request, int result, Intent data) {
        if (request != PICK_FILE || picked == null) return;
        picked.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(result, data));
        picked = null;
    }

    private class Pages extends WebViewClient {
        // Android 7 and newer call the second method, older versions the first.
        @Override
        public boolean shouldOverrideUrlLoading(WebView view, String url) {
            return openOutside(Uri.parse(url));
        }

        public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            return openOutside(request.getUrl());
        }

        private boolean openOutside(Uri url) {
            if (Uri.parse(SITE).getHost().equals(url.getHost())) return false;
            String scheme = String.valueOf(url.getScheme());
            if (scheme.equals("https") || scheme.equals("tel") || scheme.equals("mailto")) {
                try {
                    startActivity(new Intent(Intent.ACTION_VIEW, url));
                } catch (ActivityNotFoundException e) {
                    // No app on this phone can open the link.
                }
            }
            return true;
        }

        @Override
        public void onPageFinished(WebView view, String url) {
            if (opening == null) return;
            long left = 1200 - (System.currentTimeMillis() - openedAt);
            view.postDelayed(hideOpening, Math.max(0, left));
        }

        @Override
        public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
            if (request.isForMainFrame()) view.loadDataWithBaseURL(null, OFFLINE, "text/html", "utf-8", null);
        }
    }

    private class FilePicker extends WebChromeClient {
        @Override
        public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
            if (picked != null) picked.onReceiveValue(null);
            picked = callback;
            try {
                startActivityForResult(params.createIntent(), PICK_FILE);
                return true;
            } catch (ActivityNotFoundException e) {
                picked = null;
                return false;
            }
        }
    }
}
