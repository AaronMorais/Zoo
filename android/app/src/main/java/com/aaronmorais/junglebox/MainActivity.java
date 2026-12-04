package com.aaronmorais.junglebox;

import android.annotation.TargetApi;
import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.SystemClock;
import android.util.Log;
import android.view.DisplayCutout;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.WindowManager;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.window.OnBackInvokedCallback;
import android.window.OnBackInvokedDispatcher;

import androidx.webkit.WebViewAssetLoader;

import java.util.Locale;

/**
 * Jungle Box on Android is a thin shell: one full-screen web view running the
 * game bundle that ships inside the app. Nothing is loaded from the network.
 *
 * The bundle is served from the app's own assets at a made-up https address, so
 * the page gets ordinary web storage for its save and can never reach a real site.
 */
public class MainActivity extends Activity {
    private static final String HOST = "appassets.androidplatform.net";
    private static final String HOME = "https://" + HOST + "/assets/play/index.html";

    private WebView web;
    /** When the page was last restarted after losing its process. Two in a row means something is wrong. */
    private long lastRestart = -60000;

    @Override
    protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        if (Build.VERSION.SDK_INT >= 28) {
            // Draw under the camera cut-out too. The page is told where it is, below.
            WindowManager.LayoutParams lp = getWindow().getAttributes();
            lp.layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
            getWindow().setAttributes(lp);
        }

        if (Build.VERSION.SDK_INT >= 30) {
            // The game fills the whole screen and keeps clear of the camera by itself.
            // Left alone, older Androids push the picture aside and leave a bare strip.
            getWindow().setDecorFitsSystemWindows(false);
        }

        // Android 13 and later hand the Back gesture over this way. Older ones call onBackPressed.
        if (Build.VERSION.SDK_INT >= 33) BackHook.install(this);

        String query = getIntent() != null ? getIntent().getStringExtra("jbquery") : null;
        startWebView(saved, query);
        hideSystemBars();
    }

    /** Kept in a class of its own so phones older than Android 13 never have to look at it. */
    @TargetApi(33)
    private static final class BackHook {
        static void install(final MainActivity activity) {
            activity.getOnBackInvokedDispatcher().registerOnBackInvokedCallback(
                    OnBackInvokedDispatcher.PRIORITY_DEFAULT,
                    new OnBackInvokedCallback() {
                        @Override
                        public void onBackInvoked() {
                            activity.handleBack();
                        }
                    });
        }
    }

    /**
     * Builds the web view and loads the game into it. Called at launch, and again
     * if Android takes the page's process away (it does that to apps left in the
     * background when memory runs short), so the game comes back instead of the
     * app closing.
     */
    private void startWebView(Bundle saved, String query) {
        web = new WebView(this);
        web.setBackgroundColor(0xFF9CBE02);
        web.setOverScrollMode(View.OVER_SCROLL_NEVER);
        web.setHapticFeedbackEnabled(false);
        web.setLongClickable(false);
        web.setOnLongClickListener(v -> true);
        setContentView(web);

        WebSettings settings = web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setSupportZoom(false);
        settings.setTextZoom(100);

        final WebViewAssetLoader assets = new WebViewAssetLoader.Builder()
                .setDomain(HOST)
                .addPathHandler("/assets/", new WebViewAssetLoader.AssetsPathHandler(this))
                .build();
        web.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                return assets.shouldInterceptRequest(request.getUrl());
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                if (HOST.equals(uri.getHost())) return false;
                // The privacy policy and nothing else: hand it to the browser.
                if ("https".equals(uri.getScheme())) {
                    try {
                        startActivity(new Intent(Intent.ACTION_VIEW, uri));
                    } catch (RuntimeException ignored) {
                        // No browser on this device. Nothing to do.
                    }
                }
                return true;
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                tellPageAboutCutout();
            }

            @Override
            @TargetApi(Build.VERSION_CODES.O)
            public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
                if (view != web) return true;
                ViewGroup parent = (ViewGroup) view.getParent();
                if (parent != null) parent.removeView(view);
                view.destroy();
                web = null;
                long now = SystemClock.elapsedRealtime();
                boolean again = now - lastRestart > 15000;
                lastRestart = now;
                Log.w("JungleBox", "The page's process went away. " + (again ? "Starting the game again." : "Twice in a row, so closing."));
                if (isFinishing() || isDestroyed()) return true;
                if (again) {
                    startWebView(null, null);
                    hideSystemBars();
                } else {
                    finish();
                }
                return true;
            }
        });

        web.setOnApplyWindowInsetsListener((v, insets) -> {
            tellPageAboutCutout();
            return insets;
        });

        if (saved != null && web.restoreState(saved) != null) return;
        // `adb shell am start ... --es jbquery "demo=show&ff=30"` starts the game
        // in a given state. The build uses it to take screenshots.
        // A scripted start is the build testing itself, not somebody playing, so it
        // is kept out of the count of who plays (web/src/game/stats.ts).
        web.loadUrl(query == null ? HOME : HOME + "?" + (query.isEmpty() ? "quiet=1" : query + "&quiet=1"));
    }

    /** The page lays itself out around "safe areas". Tell it how wide the camera cut-out is. */
    private void tellPageAboutCutout() {
        if (web == null) return;
        float left = 0, top = 0, right = 0, bottom = 0;
        if (Build.VERSION.SDK_INT >= 28) {
            WindowInsets insets = web.getRootWindowInsets();
            DisplayCutout cutout = insets != null ? insets.getDisplayCutout() : null;
            if (cutout != null) {
                float density = getResources().getDisplayMetrics().density;
                left = cutout.getSafeInsetLeft() / density;
                top = cutout.getSafeInsetTop() / density;
                right = cutout.getSafeInsetRight() / density;
                bottom = cutout.getSafeInsetBottom() / density;
            }
        }
        // Even margins look right on a phone held sideways, whichever side the camera is on.
        float side = Math.max(left, right);
        String js = String.format(Locale.US,
                "(function(){window.__jbInsets={l:%.1f,t:%.1f,r:%.1f,b:%.1f};window.dispatchEvent(new Event('resize'));})()",
                side, top, side, bottom);
        web.evaluateJavascript(js, null);
    }

    private void hideSystemBars() {
        if (Build.VERSION.SDK_INT >= 30) {
            WindowInsetsController controller = getWindow().getInsetsController();
            if (controller != null) {
                controller.hide(WindowInsets.Type.systemBars());
                controller.setSystemBarsBehavior(WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
            }
        } else {
            getWindow().getDecorView().setSystemUiVisibility(
                    View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                            | View.SYSTEM_UI_FLAG_FULLSCREEN
                            | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                            | View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                            | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                            | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION);
        }
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) hideSystemBars();
    }

    @Override
    protected void onPause() {
        if (web != null) {
            // Pause the round before the page goes quiet, so nothing escapes while you are away.
            web.evaluateJavascript("(function(){var a=window.__jb;if(a&&a.mode==='play')a.pause();})()", null);
            web.onPause();
        }
        super.onPause();
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (web != null) web.onResume();
        hideSystemBars();
    }

    @Override
    protected void onSaveInstanceState(Bundle out) {
        super.onSaveInstanceState(out);
        if (web != null) web.saveState(out);
    }

    @Override
    public void onBackPressed() {
        handleBack();
    }

    /** Back pauses a round, steps out of a menu screen, and leaves the app from the title screen. */
    void handleBack() {
        if (web == null) {
            finish();
            return;
        }
        web.evaluateJavascript(
                "(function(){var a=window.__jb;return a&&a.back&&a.back()?'stay':'leave';})()",
                value -> {
                    if (value == null || value.contains("leave")) finish();
                });
    }

    @Override
    protected void onDestroy() {
        if (web != null) web.destroy();
        super.onDestroy();
    }
}
