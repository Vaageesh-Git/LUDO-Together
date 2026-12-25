package com.vaageesh.ludotogether;

import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.view.View;
import android.webkit.JavascriptInterface;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.TextView;

public class MainActivity extends Activity {
    private WebView web;
    private LinearLayout offline;
    private Uri server;
    private Uri launchUrl;
    private Uri gameUrl(Intent intent) {
        Uri link = intent == null ? null : intent.getData();
        if (link == null || !"ludotogether".equals(link.getScheme()) || !"join".equals(link.getHost())) return server;
        String room = link.getQueryParameter("room");
        if (room == null || !room.matches("[a-f0-9]{10}")) return server;
        return server.buildUpon().path("/").clearQuery().appendQueryParameter("room", room)
            .appendQueryParameter("join", "1").build();
    }
    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        server = Uri.parse(getString(R.string.server_url));
        launchUrl = gameUrl(getIntent());
        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        web = new WebView(this);
        web.getSettings().setJavaScriptEnabled(true);
        web.getSettings().setDomStorageEnabled(true);
        web.addJavascriptInterface(new ShareBridge(), "LudoNative");
        web.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri u = request.getUrl();
                return !sameServer(u);
            }
            @Override public void onPageFinished(WebView view, String url) {
                if (offline != null && web.getVisibility() == View.VISIBLE) offline.setVisibility(View.GONE);
            }
            @Override public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                if (request.isForMainFrame()) {
                    web.setVisibility(View.GONE);
                    offline.setVisibility(View.VISIBLE);
                }
            }
        });
        root.addView(web, new LinearLayout.LayoutParams(-1, 0, 1));
        offline = new LinearLayout(this);
        offline.setOrientation(LinearLayout.VERTICAL);
        offline.setPadding(40, 64, 40, 40);
        TextView text = new TextView(this);
        text.setText("Ludo Together\n\nCheck your internet connection and try again.\n\nMade by Vaageesh");
        text.setTextSize(20);
        offline.addView(text);
        Button retry = new Button(this);
        retry.setText("Try again");
        retry.setOnClickListener(v -> {
            offline.setVisibility(View.GONE);
            web.setVisibility(View.VISIBLE);
            web.loadUrl(launchUrl.toString());
        });
        offline.addView(retry);
        offline.setVisibility(View.GONE);
        root.addView(offline);
        setContentView(root);
        web.loadUrl(launchUrl.toString());
    }
    @Override protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        launchUrl = gameUrl(intent);
        if (web != null) {
            offline.setVisibility(View.GONE);
            web.setVisibility(View.VISIBLE);
            web.loadUrl(launchUrl.toString());
        }
    }
    private boolean sameServer(Uri u) {
        return java.util.Objects.equals(server.getScheme(), u.getScheme())
            && java.util.Objects.equals(server.getHost(), u.getHost())
            && server.getPort() == u.getPort();
    }
    public class ShareBridge {
        @JavascriptInterface public void share(String value) {
            Uri uri = Uri.parse(value);
            boolean appLink = "ludotogether".equals(uri.getScheme()) && "join".equals(uri.getHost());
            if (!appLink && !sameServer(uri)) return;
            String room = uri.getQueryParameter("room");
            if (room == null || !room.matches("[a-f0-9]{10}")) return;
            runOnUiThread(() -> {
                Intent send = new Intent(Intent.ACTION_SEND);
                send.setType("text/plain");
                send.putExtra(Intent.EXTRA_TEXT, "Join our Ludo game: " + value + "\nRoom code: " + room);
                startActivity(Intent.createChooser(send, "Share invite"));
            });
        }
    }
    @Override public void onBackPressed() {
        if (web.canGoBack()) web.goBack(); else super.onBackPressed();
    }
    @Override protected void onDestroy() {
        web.removeJavascriptInterface("LudoNative");
        web.destroy();
        super.onDestroy();
    }
}
