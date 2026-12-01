package ru.mydashadmin.owner;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Color;
import android.webkit.CookieManager;
import android.widget.RemoteViews;
import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.net.HttpURLConnection;
import java.net.URL;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.json.JSONArray;
import org.json.JSONObject;

public class EmployeeScheduleWidgetProvider extends AppWidgetProvider {

    public static final String ACTION_REFRESH = "ru.mydashadmin.owner.ACTION_REFRESH_WIDGET";
    private static final String PREFS_NAME = "dashadmin_employee_schedule_widget";
    private static final String ENDPOINT = "https://mydashadmin.ru/api/mobile/employee-schedule-widget";
    private static final ExecutorService EXECUTOR = Executors.newSingleThreadExecutor();

    private static final int[] WEEKDAY_IDS = {
        R.id.widget_day_w_0, R.id.widget_day_w_1, R.id.widget_day_w_2,
        R.id.widget_day_w_3, R.id.widget_day_w_4, R.id.widget_day_w_5, R.id.widget_day_w_6
    };
    private static final int[] DAYNUM_IDS = {
        R.id.widget_day_n_0, R.id.widget_day_n_1, R.id.widget_day_n_2,
        R.id.widget_day_n_3, R.id.widget_day_n_4, R.id.widget_day_n_5, R.id.widget_day_n_6
    };
    private static final int[] SHIFT_IDS = {
        R.id.widget_day_s_0, R.id.widget_day_s_1, R.id.widget_day_s_2,
        R.id.widget_day_s_3, R.id.widget_day_s_4, R.id.widget_day_s_5, R.id.widget_day_s_6
    };

    private static final int COLOR_DAY = Color.parseColor("#FBBF24");
    private static final int COLOR_NIGHT = Color.parseColor("#818CF8");
    private static final int COLOR_OFF = Color.parseColor("#475569");
    private static final int COLOR_TODAY = Color.parseColor("#FFFFFF");
    private static final int COLOR_MUTED = Color.parseColor("#CBD5E1");
    private static final int COLOR_WEEKDAY_TODAY = Color.parseColor("#38BDF8");
    private static final int COLOR_WEEKDAY_OTHER = Color.parseColor("#64748B");

    @Override
    public void onUpdate(Context context, AppWidgetManager appWidgetManager, int[] appWidgetIds) {
        renderFromCache(context, appWidgetManager, appWidgetIds);
        fetchAndUpdate(context, appWidgetManager, appWidgetIds);
    }

    @Override
    public void onReceive(Context context, Intent intent) {
        super.onReceive(context, intent);
        if (ACTION_REFRESH.equals(intent.getAction())) {
            AppWidgetManager manager = AppWidgetManager.getInstance(context);
            int[] ids = manager.getAppWidgetIds(new ComponentName(context, EmployeeScheduleWidgetProvider.class));
            if (ids != null && ids.length > 0) {
                fetchAndUpdate(context, manager, ids);
            }
        }
    }

    private static void renderFromCache(Context context, AppWidgetManager manager, int[] ids) {
        SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        String payload = prefs.getString("payloadJson", null);
        String updatedTime = prefs.getString("updatedTime", "");
        String errorText = prefs.getString("errorText", null);
        applyViews(context, manager, ids, payload, updatedTime, errorText);
    }

    private static void applyViews(
        Context context,
        AppWidgetManager manager,
        int[] ids,
        String payloadJson,
        String updatedTime,
        String errorText
    ) {
        Intent openIntent = new Intent(context, MainActivity.class);
        openIntent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent openPending = PendingIntent.getActivity(
            context,
            10,
            openIntent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        Intent refreshIntent = new Intent(context, EmployeeScheduleWidgetProvider.class);
        refreshIntent.setAction(ACTION_REFRESH);
        PendingIntent refreshPending = PendingIntent.getBroadcast(
            context,
            11,
            refreshIntent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        JSONObject json = null;
        if (payloadJson != null && !payloadJson.isEmpty()) {
            try {
                json = new JSONObject(payloadJson);
            } catch (Exception ignored) {
            }
        }

        String clubName = json != null ? json.optString("clubName", "График работы") : "График работы";
        boolean isOnline = json != null && json.optBoolean("isOnline", false);
        String headline = json != null ? json.optString("headline", "Откройте DashAdmin для входа") : "Откройте DashAdmin для входа";
        JSONArray days = json != null ? json.optJSONArray("days") : null;

        for (int widgetId : ids) {
            RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_employee_schedule);
            views.setOnClickPendingIntent(R.id.widget_emp_root, openPending);
            views.setOnClickPendingIntent(R.id.widget_emp_refresh_btn, refreshPending);

            views.setTextViewText(R.id.widget_emp_club_name, clubName);
            views.setTextViewText(R.id.widget_emp_updated_at, updatedTime != null ? updatedTime : "");

            if (errorText != null && !errorText.isEmpty()) {
                views.setImageViewResource(R.id.widget_emp_dot, R.drawable.widget_dot_offline);
                views.setTextViewText(R.id.widget_emp_headline, errorText);
            } else {
                views.setImageViewResource(
                    R.id.widget_emp_dot,
                    isOnline ? R.drawable.widget_dot_online : R.drawable.widget_dot_offline
                );
                views.setTextViewText(R.id.widget_emp_headline, headline);
            }

            if (days != null) {
                for (int i = 0; i < 7 && i < days.length(); i++) {
                    JSONObject day = days.optJSONObject(i);
                    if (day == null) continue;
                    boolean isToday = day.optBoolean("isToday", i == 0);
                    String weekday = day.optString("weekday", "—");
                    String dayNum = day.optString("dayNum", "·");
                    String shift = day.isNull("shift") ? null : day.optString("shift", null);

                    views.setTextViewText(WEEKDAY_IDS[i], weekday);
                    views.setTextColor(WEEKDAY_IDS[i], isToday ? COLOR_WEEKDAY_TODAY : COLOR_WEEKDAY_OTHER);

                    views.setTextViewText(DAYNUM_IDS[i], dayNum);
                    views.setTextColor(DAYNUM_IDS[i], isToday ? COLOR_TODAY : COLOR_MUTED);

                    if ("DAY".equals(shift)) {
                        views.setTextViewText(SHIFT_IDS[i], "День");
                        views.setTextColor(SHIFT_IDS[i], COLOR_DAY);
                    } else if ("NIGHT".equals(shift)) {
                        views.setTextViewText(SHIFT_IDS[i], "Ночь");
                        views.setTextColor(SHIFT_IDS[i], COLOR_NIGHT);
                    } else {
                        views.setTextViewText(SHIFT_IDS[i], "—");
                        views.setTextColor(SHIFT_IDS[i], COLOR_OFF);
                    }
                }
            }

            manager.updateAppWidget(widgetId, views);
        }
    }

    private static void fetchAndUpdate(Context context, AppWidgetManager manager, int[] ids) {
        final Context appContext = context.getApplicationContext();
        EXECUTOR.execute(() -> {
            HttpURLConnection conn = null;
            try {
                String cookies = null;
                try {
                    cookies = CookieManager.getInstance().getCookie("https://mydashadmin.ru");
                } catch (Throwable ignored) {
                }

                if (cookies == null || !cookies.contains("session_user_id")) {
                    SharedPreferences prefs = appContext.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
                    prefs.edit().putString("errorText", "Войдите в приложение DashAdmin").apply();
                    renderFromCache(appContext, manager, ids);
                    return;
                }

                URL url = new URL(ENDPOINT);
                conn = (HttpURLConnection) url.openConnection();
                conn.setRequestMethod("GET");
                conn.setConnectTimeout(8000);
                conn.setReadTimeout(8000);
                conn.setRequestProperty("Cookie", cookies);
                conn.setRequestProperty("Accept", "application/json");

                int code = conn.getResponseCode();
                if (code == 401) {
                    SharedPreferences prefs = appContext.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
                    prefs.edit().putString("errorText", "Войдите в приложение DashAdmin").apply();
                    renderFromCache(appContext, manager, ids);
                    return;
                }
                if (code < 200 || code >= 300) {
                    return;
                }

                StringBuilder sb = new StringBuilder();
                try (BufferedReader reader = new BufferedReader(new InputStreamReader(conn.getInputStream()))) {
                    String line;
                    while ((line = reader.readLine()) != null) {
                        sb.append(line);
                    }
                }

                String payload = sb.toString();
                // Validate JSON before saving
                new JSONObject(payload);
                String updatedTime = new SimpleDateFormat("HH:mm", Locale.getDefault()).format(new Date());

                SharedPreferences prefs = appContext.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
                prefs.edit()
                    .putString("payloadJson", payload)
                    .putString("updatedTime", updatedTime)
                    .remove("errorText")
                    .apply();

                applyViews(appContext, manager, ids, payload, updatedTime, null);
            } catch (Exception ignored) {
                // Keep cached widget values on transient network failure
            } finally {
                if (conn != null) {
                    conn.disconnect();
                }
            }
        });
    }
}
