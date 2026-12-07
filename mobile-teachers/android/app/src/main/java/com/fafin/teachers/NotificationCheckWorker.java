package com.fafin.teachers;

import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;

import androidx.annotation.NonNull;
import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import androidx.work.Constraints;
import androidx.work.ExistingPeriodicWorkPolicy;
import androidx.work.NetworkType;
import androidx.work.PeriodicWorkRequest;
import androidx.work.WorkManager;
import androidx.work.Worker;
import androidx.work.WorkerParameters;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.TimeUnit;

/**
 * إشعارات المعلم في الخلفية: كل 15 دقيقة (أقل فترة يسمح بها أندرويد) يسأل نفس API المنصة:
 * 1) التنبيهات غير المقروءة التي يُنشئها الخادم الحالي: تكليف تدريسي جديد، إعلان/تعميم، رسالة،
 *    اعتماد العلامات أو إعادتها أو إعادة فتحها من الإدارة.
 * 2) تذكير بتسجيل الحضور: من جدول اليوم الفعلي (/attendance/my-today) للحصص التي بدأت منذ
 *    10 دقائق ولم يُسجل حضورها بعد (مرة واحدة لكل حصة).
 * لا خدمات خارجية ولا قاعدة بيانات منفصلة.
 * يقرأ الرمز وعنوان API من SharedPreferences "CapacitorStorage" التي يكتبها التطبيق.
 */
public class NotificationCheckWorker extends Worker {
    static final String PREFS = "CapacitorStorage";
    static final String CHANNEL_ID = "school_updates";
    static final String WORK_NAME = "fafin-notification-check";
    private static final int MAX_SHOWN = 5;

    public NotificationCheckWorker(@NonNull Context context, @NonNull WorkerParameters params) {
        super(context, params);
    }

    public static void createChannel(Context ctx) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationChannel ch = new NotificationChannel(CHANNEL_ID, "إشعارات المعلم", NotificationManager.IMPORTANCE_HIGH);
            ch.setDescription("التكليفات، التعاميم، الرسائل، اعتماد العلامات وتذكير تسجيل الحضور");
            NotificationManager nm = ctx.getSystemService(NotificationManager.class);
            if (nm != null) nm.createNotificationChannel(ch);
        }
    }

    public static void schedule(Context ctx) {
        Constraints c = new Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build();
        PeriodicWorkRequest req = new PeriodicWorkRequest.Builder(NotificationCheckWorker.class, 15, TimeUnit.MINUTES)
                .setConstraints(c)
                .build();
        WorkManager.getInstance(ctx).enqueueUniquePeriodicWork(WORK_NAME, ExistingPeriodicWorkPolicy.KEEP, req);
    }

    @NonNull
    @Override
    public Result doWork() {
        Context ctx = getApplicationContext();
        SharedPreferences prefs = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        if ("false".equals(prefs.getString("notifyEnabled", null))) return Result.success();
        String token = prefs.getString("token", null);
        String base = prefs.getString("apiBase", null);
        if (token == null || base == null || !base.startsWith("https://")) return Result.success();
        try {
            remindAttendance(ctx, prefs, base, token);
        } catch (Exception ignored) {
            // التذكير اختياري ولا يمنع فحص التنبيهات
        }
        return checkNotifications(ctx, prefs, base, token);
    }

    private static String getJson(String url, String token) throws Exception {
        HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
        try {
            c.setRequestProperty("Authorization", "Bearer " + token);
            c.setRequestProperty("Accept", "application/json");
            c.setConnectTimeout(30_000);
            c.setReadTimeout(80_000);
            if (c.getResponseCode() != 200) return null;
            StringBuilder sb = new StringBuilder();
            try (BufferedReader r = new BufferedReader(new InputStreamReader(c.getInputStream(), StandardCharsets.UTF_8))) {
                String line;
                while ((line = r.readLine()) != null) sb.append(line);
            }
            return sb.toString();
        } finally {
            c.disconnect();
        }
    }

    /** تذكير بتسجيل الحضور للحصص التي بدأت منذ 10 دقائق ولم يُسجل حضورها (مرة واحدة لكل حصة في اليوم) */
    private void remindAttendance(Context ctx, SharedPreferences prefs, String base, String token) throws Exception {
        java.util.Calendar now = java.util.Calendar.getInstance();
        String today = String.format(java.util.Locale.US, "%04d-%02d-%02d", now.get(java.util.Calendar.YEAR), now.get(java.util.Calendar.MONTH) + 1, now.get(java.util.Calendar.DAY_OF_MONTH));
        int minutesNow = now.get(java.util.Calendar.HOUR_OF_DAY) * 60 + now.get(java.util.Calendar.MINUTE);
        if (minutesNow < 6 * 60 || minutesNow > 18 * 60) return; // خارج ساعات الدوام
        String todayJson = getJson(base + "/attendance/my-today", token);
        String periodsJson = getJson(base + "/periods", token);
        if (todayJson == null || periodsJson == null) return;
        JSONArray entries = new JSONArray(todayJson);
        JSONArray periods = new JSONArray(periodsJson);
        String done = prefs.getString("attRemindDone", "");
        if (!done.startsWith(today)) done = today;
        boolean changed = false;
        for (int i = 0; i < entries.length(); i++) {
            JSONObject e = entries.getJSONObject(i);
            if (e.optBoolean("recorded", true)) continue;
            int periodNo = e.optInt("periodNo", -1);
            String start = null;
            for (int j = 0; j < periods.length(); j++) {
                JSONObject p = periods.getJSONObject(j);
                if (p.optInt("number") == periodNo) start = p.optString("startTime", null);
            }
            if (start == null || !start.matches("\\d{1,2}:\\d{2}")) continue;
            String[] hm = start.split(":");
            int startMin = Integer.parseInt(hm[0]) * 60 + Integer.parseInt(hm[1]);
            if (minutesNow < startMin + 10) continue;
            String key = e.optString("id");
            if (done.contains("|" + key)) continue;
            JSONObject section = e.optJSONObject("section");
            JSONObject ss = e.optJSONObject("sectionSubject");
            String subject = ss != null && ss.optJSONObject("subject") != null ? ss.optJSONObject("subject").optString("name", "") : "";
            String secName = section != null ? (section.optJSONObject("gradeLevel") != null ? section.optJSONObject("gradeLevel").optString("name", "") + " — " : "") + section.optString("name", "") : "";
            JSONObject n = new JSONObject();
            n.put("id", "att-" + today + "-" + key);
            n.put("title", "تذكير: سجّل حضور الحصة " + periodNo);
            n.put("body", subject + " · " + secName);
            n.put("link", "/teacher/attendance");
            if (NotificationManagerCompat.from(ctx).areNotificationsEnabled()) {
                createChannel(ctx);
                show(ctx, n);
            }
            done = done + "|" + key;
            changed = true;
        }
        if (changed || !prefs.getString("attRemindDone", "").startsWith(today)) prefs.edit().putString("attRemindDone", done).apply();
    }

    private Result checkNotifications(Context ctx, SharedPreferences prefs, String base, String token) {
        HttpURLConnection conn = null;
        try {
            conn = (HttpURLConnection) new URL(base + "/notifications?unread=true").openConnection();
            conn.setRequestProperty("Authorization", "Bearer " + token);
            conn.setRequestProperty("Accept", "application/json");
            conn.setConnectTimeout(30_000);
            conn.setReadTimeout(80_000); // الخادم قد يحتاج قرابة دقيقة ليستيقظ في أول طلب
            int code = conn.getResponseCode();
            if (code == 401 || code == 403) return Result.success(); // انتهت الجلسة: يعيد المعلم الدخول من التطبيق
            if (code != 200) return Result.retry();

            StringBuilder sb = new StringBuilder();
            try (BufferedReader r = new BufferedReader(new InputStreamReader(conn.getInputStream(), StandardCharsets.UTF_8))) {
                String line;
                while ((line = r.readLine()) != null) sb.append(line);
            }
            JSONArray arr = new JSONArray(sb.toString());

            // التواريخ بصيغة ISO-8601 UTC الموحدة، فالمقارنة النصية تكفي
            String since = prefs.getString("notifySince", null);
            String newest = since;
            List<JSONObject> fresh = new ArrayList<>();
            for (int i = 0; i < arr.length(); i++) {
                JSONObject n = arr.getJSONObject(i);
                String created = n.optString("createdAt", "");
                if (newest == null || created.compareTo(newest) > 0) newest = created;
                if (since != null && created.compareTo(since) > 0) fresh.add(n);
            }
            if (newest != null) prefs.edit().putString("notifySince", newest).apply();
            if (since == null || fresh.isEmpty()) return Result.success();
            if (!NotificationManagerCompat.from(ctx).areNotificationsEnabled()) return Result.success();

            createChannel(ctx);
            // القائمة مرتبة من الأحدث؛ نعرض الأقدم أولاً حتى يظهر الأحدث في الأعلى
            int shown = 0;
            for (int i = Math.min(fresh.size(), MAX_SHOWN) - 1; i >= 0; i--) {
                show(ctx, fresh.get(i));
                shown++;
            }
            if (fresh.size() > shown) {
                JSONObject more = new JSONObject();
                more.put("id", "more");
                more.put("title", "لديك " + fresh.size() + " تنبيهات جديدة من المدرسة");
                more.put("body", "افتح التطبيق لعرض جميع التنبيهات");
                more.put("link", "");
                show(ctx, more);
            }
            return Result.success();
        } catch (Exception e) {
            return Result.retry();
        } finally {
            if (conn != null) conn.disconnect();
        }
    }

    private void show(Context ctx, JSONObject n) {
        String id = n.optString("id", String.valueOf(System.currentTimeMillis()));
        int notifId = id.hashCode();
        Intent open = new Intent(ctx, MainActivity.class);
        open.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        open.putExtra("link", n.isNull("link") ? "" : n.optString("link", ""));
        open.putExtra("notificationId", id);
        int flags = PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M ? PendingIntent.FLAG_IMMUTABLE : 0);
        PendingIntent pi = PendingIntent.getActivity(ctx, notifId, open, flags);
        String body = n.isNull("body") ? "" : n.optString("body", "");
        NotificationCompat.Builder b = new NotificationCompat.Builder(ctx, CHANNEL_ID)
                .setSmallIcon(R.drawable.ic_stat_notify)
                .setColor(0xFF048442)
                .setContentTitle(n.optString("title", "مدرسة فافين"))
                .setContentText(body)
                .setStyle(new NotificationCompat.BigTextStyle().bigText(body))
                .setPriority(NotificationCompat.PRIORITY_HIGH)
                .setAutoCancel(true)
                .setContentIntent(pi);
        try {
            NotificationManagerCompat.from(ctx).notify(notifId, b.build());
        } catch (SecurityException ignored) {
            // لم يُمنح إذن الإشعارات
        }
    }
}
