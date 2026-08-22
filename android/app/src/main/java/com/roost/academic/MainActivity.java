package com.roost.academic;

import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import com.getcapacitor.BridgeActivity;
import com.roost.academic.widget.RoostWidgetPlugin;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(RoostWidgetPlugin.class);
        handleDeepLinkIntent(getIntent());
        super.onCreate(savedInstanceState);
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        handleDeepLinkIntent(intent);
    }

    private void handleDeepLinkIntent(Intent intent) {
        if (intent == null) return;
        if (intent.getData() == null) {
            String route = null;
            if (intent.getExtras() != null) {
                for (String key : intent.getExtras().keySet()) {
                    if (key.equalsIgnoreCase("route") || key.equalsIgnoreCase("param_route")) {
                        Object val = intent.getExtras().get(key);
                        if (val instanceof String) {
                            route = (String) val;
                            break;
                        }
                    }
                }
            }
            if (route == null) {
                route = intent.getStringExtra("route");
            }
            if (route != null && !route.isEmpty()) {
                if (!route.startsWith("roost://")) {
                    route = "roost://app" + (route.startsWith("/") ? route : "/" + route);
                }
                intent.setData(Uri.parse(route));
            } else {
                intent.setData(Uri.parse("roost://app/timer"));
            }
        }
    }
}
