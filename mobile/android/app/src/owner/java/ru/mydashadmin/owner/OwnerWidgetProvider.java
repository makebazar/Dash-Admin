package ru.mydashadmin.owner;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.webkit.CookieManager;
import android.widget.RemoteViews;
import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.net.HttpURLConnection;
import java.net.URL;
import java.text.DecimalFormat;
import java.text.DecimalFormatSymbols;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.json.JSONObject;

public class OwnerWidgetProvider extends AppWidgetProvider {

    public static final String ACTION_REFRESH = "ru.mydashadmin.owner.ACTION_REFRESH_WIDGET";
    private static final String PREFS_NAME = "dashadmin_owner_widget";
    private static final String ENDPOINT = "https://mydashadmin.ru/api/mobile/widget-summary";
    private static final ExecutorService EXECUTOR = Executors.newSingleThreadExecutor();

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
            int[] ids = manager.getAppWidgetIds(new ComponentName(context, OwnerWidgetProvider.class));
            if (ids != null && ids.length > 0) {
                fetchAndUpdate(context, manager, ids);
            }
        }
    }

    private static String formatRubles(long amount) {
        DecimalFormatSymbols symbols = new DecimalFormatSymbols(new Locale("ru", "RU"));
        symbols.setGroupingSeparator(' ');
        DecimalFormat df = new DecimalFormat("#,###", symbols);
        return df.format(amount) + " ₽";
    }

    private static void renderFromCache(Context context, AppWidgetManager manager, int[] ids) {
        SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        String clubName = prefs.getString("clubName", "DashAdmin");
        long today = prefs.getLong("todayRevenue", -1);
        long yesterday = prefs.getLong("yesterdayRevenue", -1);
        String activeUser = prefs.getString("activeShiftUser", null);
        String updatedTime = prefs.getString("updatedTime", "");
        String errorText = prefs.getString("errorText", null);

        applyViews(context, manager, ids, clubName, today, yesterday, activeUser, updatedTime, errorText);
    }

    private static void applyViews(
        Context context,
        AppWidgetManager manager,
        int[] ids,
        String clubName,
        long today,
        long yesterday,
        String activeUser,
        String updatedTime,
        String errorText
    ) {
        Intent openIntent = new Intent(context, MainActivity.class);
        openIntent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent openPending = PendingIntent.getActivity(
            context,
            0,
            openIntent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        Intent refreshIntent = new Intent(context, OwnerWidgetProvider.class);
        refreshIntent.setAction(ACTION_REFRESH);
        PendingIntent refreshPending = PendingIntent.getBroadcast(
            context,
            1,
            refreshIntent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        for (int widgetId : ids) {
            RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_owner_summary);
            views.setOnClickPendingIntent(R.id.widget_root, openPending);
            views.setOnClickPendingIntent(R.id.widget_refresh_btn, refreshPending);

            views.setTextViewText(R.id.widget_club_name, clubName != null ? clubName : "DashAdmin");
            views.setTextViewText(R.id.widget_updated_at, updatedTime != null ? updatedTime : "");
            views.setTextViewText(R.id.widget_today_revenue, today >= 0 ? formatRubles(today) : "— ₽");
            views.setTextViewText(R.id.widget_yesterday_revenue, yesterday >= 0 ? formatRubles(yesterday) : "— ₽");

            if (errorText != null && !errorText.isEmpty()) {
                views.setImageViewResource(R.id.widget_shift_dot, R.drawable.widget_dot_offline);
                views.setTextViewText(R.id.widget_shift_text, errorText);
            } else if (activeUser != null && !activeUser.isEmpty()) {
                views.setImageViewResource(R.id.widget_shift_dot, R.drawable.widget_dot_online);
                views.setTextViewText(R.id.widget_shift_text, "На смене: " + activeUser);
            } else {
                views.setImageViewResource(R.id.widget_shift_dot, R.drawable.widget_dot_offline);
                views.setTextViewText(R.id.widget_shift_text, "Смена не открыта");
            }

            SharedPreferences p = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
            String day = p.getString("dayShiftUser", null);
            String night = p.getString("nightShiftUser", null);
            String next = p.getString("nextShiftUser", null);
            String nextLabel = p.getString("nextShiftLabel", null);
            views.setTextViewText(R.id.widget_day_night_text,
                "День: " + (day != null ? day : "—") + " · Ночь: " + (night != null ? night : "—"));
            views.setTextViewText(R.id.widget_next_shift_text,
                next != null ? "След.: " + next + (nextLabel != null ? " (" + nextLabel + ")" : "") : "");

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

                JSONObject json = new JSONObject(sb.toString());
                String clubName = json.optString("clubName", "DashAdmin");
                long today = json.optLong("todayRevenue", 0);
                long yesterday = json.optLong("yesterdayRevenue", 0);
                String activeUser = json.isNull("activeShiftUser") ? null : json.optString("activeShiftUser", null);
                String updatedTime = new SimpleDateFormat("HH:mm", Locale.getDefault()).format(new Date());

                SharedPreferences prefs = appContext.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
                prefs.edit()
                    .putString("clubName", clubName)
                    .putLong("todayRevenue", today)
                    .putLong("yesterdayRevenue", yesterday)
                    .putString("activeShiftUser", activeUser)
                    .putString("dayShiftUser", json.isNull("dayShiftUser") ? null : json.optString("dayShiftUser", null))
                    .putString("nightShiftUser", json.isNull("nightShiftUser") ? null : json.optString("nightShiftUser", null))
                    .putString("nextShiftUser", json.isNull("nextShiftUser") ? null : json.optString("nextShiftUser", null))
                    .putString("nextShiftLabel", json.isNull("nextShiftLabel") ? null : json.optString("nextShiftLabel", null))
                    .putString("updatedTime", updatedTime)
                    .remove("errorText")
                    .apply();

                applyViews(appContext, manager, ids, clubName, today, yesterday, activeUser, updatedTime, null);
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
