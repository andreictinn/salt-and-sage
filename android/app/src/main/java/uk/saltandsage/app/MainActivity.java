package uk.saltandsage.app;

import android.content.Intent;
import android.os.Bundle;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;
import org.json.JSONObject;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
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
}
