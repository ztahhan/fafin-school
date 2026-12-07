package com.fafin.teachers;

import android.content.Context;
import android.content.Intent;
import android.os.Bundle;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        NotificationCheckWorker.createChannel(this);
        NotificationCheckWorker.schedule(this);
        rememberNotificationLink(getIntent());
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        rememberNotificationLink(intent);
    }

    /** عند النقر على إشعار: نحفظ رابطه ليفتح التطبيق الشاشة المناسبة (التنبيهات، الرسائل، العلامات…) */
    private void rememberNotificationLink(Intent intent) {
        if (intent == null || !intent.hasExtra("link")) return;
        String link = intent.getStringExtra("link");
        getSharedPreferences(NotificationCheckWorker.PREFS, Context.MODE_PRIVATE)
                .edit()
                .putString("pendingLink", link == null ? "" : link)
                .apply();
        intent.removeExtra("link");
    }
}
