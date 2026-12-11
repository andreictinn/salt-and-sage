package uk.saltandsage.app;

import android.content.Intent;
import android.os.Bundle;
import android.webkit.JavascriptInterface;
import androidx.activity.EdgeToEdge;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;
import org.json.JSONObject;

public class MainActivity extends BridgeActivity {

    private String pendingShareJson = null;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);

        if (this.bridge != null && this.bridge.getWebView() != null) {
            this.bridge.getWebView().addJavascriptInterface(new SaltSageNativeBridge(), "SaltSageNative");
        }

        dispatchShareIntent(getIntent());
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        dispatchShareIntent(intent);
    }

    private void dispatchShareIntent(Intent intent) {
        if (intent == null || !Intent.ACTION_SEND.equals(intent.getAction())) {
            return;
        }
        String type = intent.getType();
        if (type == null || !type.startsWith("text/")) {
            return;
        }
        String sharedText = intent.getStringExtra(Intent.EXTRA_TEXT);
        String sharedTitle = intent.getStringExtra(Intent.EXTRA_SUBJECT);
        if (sharedText == null || sharedText.trim().isEmpty()) {
            return;
        }
        try {
            JSONObject payload = new JSONObject();
            payload.put("text", sharedText);
            if (sharedTitle != null) {
                payload.put("title", sharedTitle);
            }
            String json = payload.toString();
            synchronized (this) {
                this.pendingShareJson = json;
            }
            String js = "window.__SALT_SAGE_SHARED__ = " + json + ";"
                + "window.dispatchEvent(new CustomEvent('saltandsage:share', { detail: " + json + " }));";
            if (this.bridge != null && this.bridge.getWebView() != null) {
                this.bridge.getWebView().post(() ->
                    this.bridge.getWebView().evaluateJavascript(js, null)
                );
            }
        } catch (Exception ignored) {
            // Ignore malformed share payloads
        }
    }

    public class SaltSageNativeBridge {
        @JavascriptInterface
        public synchronized String consumePendingShare() {
            String out = pendingShareJson;
            pendingShareJson = null;
            return out;
        }

        @JavascriptInterface
        public void setStatusBarDarkTheme(boolean isDarkBackground) {
            runOnUiThread(() -> {
                WindowInsetsControllerCompat controller =
                    WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView());
                controller.setAppearanceLightStatusBars(!isDarkBackground);
                controller.setAppearanceLightNavigationBars(!isDarkBackground);
            });
        }
    }
}
