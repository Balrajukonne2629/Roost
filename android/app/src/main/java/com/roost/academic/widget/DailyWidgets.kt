package com.roost.academic.widget

import android.app.AlarmManager
import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.util.Log
import android.os.PersistableBundle
import org.json.JSONArray
import org.json.JSONObject
import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter

internal object DailyWidgets {
    private fun prefs(ctx: Context) = ctx.getSharedPreferences("daily_widgets", Context.MODE_PRIVATE)

    fun installed(ctx: Context): Boolean {
        val manager = AppWidgetManager.getInstance(ctx)
        return listOf(RoostTodayWidget::class.java, RoostBreakdownWidget::class.java).any {
            manager.getAppWidgetIds(ComponentName(ctx, it)).isNotEmpty()
        }
    }

    fun scheduleDay(ctx: Context, zone: ZoneId?) {
        val alarm = ctx.getSystemService(AlarmManager::class.java) ?: return
        val intent = Intent(ctx, RoostWidgetBootReceiver::class.java).setAction("STUDY_DAY")
        val pi = PendingIntent.getBroadcast(ctx, 31, intent, PendingIntent.FLAG_IMMUTABLE)
        if (zone == null) alarm.cancel(pi)
        else alarm.set(AlarmManager.RTC, StudyDay(Instant.now(), zone).end.toEpochMilli(), pi)
    }

    fun refresh(ctx: Context) {
        val user = NativeSession.owner(ctx).current?.user
        val cache = prefs(ctx)
        if (user == null || cache.getString("user", null) != user) cache.edit().clear().apply()
        if (user == null || !installed(ctx)) {
            scheduleDay(ctx, null)
            return
        }
        WidgetJobService.enqueue(ctx, user)
    }

    fun save(ctx: Context, user: String, day: StudyDay?, now: Instant) {
        val cache = prefs(ctx)
        if (day != null) {
            cache.edit().putString("user", user).putString("zone", day.zone.id)
                .putLong("end", day.end.toEpochMilli()).putLong("updated", now.toEpochMilli())
                .putString("total", day.total).putString("lines", day.lines)
                .putBoolean("stale", false).apply()
        } else {
            cache.edit().putBoolean("stale", true).apply()
        }
        scheduleDay(ctx, day?.zone ?: ZoneId.of(cache.getString("zone", "UTC")!!))
    }

    data class Display(val total: String, val lines: String, val stamp: String = "")

    fun display(ctx: Context, user: String?, now: Long): Display {
        val cache = prefs(ctx)
        if (user == null || cache.getString("user", null) != user) {
            if (cache.contains("user")) cache.edit().clear().apply()
            val message = if (user == null) "Sign in" else "Not synced yet"
            return Display(message, message)
        }
        val oldDay = now >= cache.getLong("end", 0)
        val stamp = if (oldDay || cache.getBoolean("stale", false)) {
            val zone = ZoneId.of(cache.getString("zone", "UTC")!!)
            val pattern = if (oldDay) "MMM d HH:mm" else "'Updated' HH:mm"
            DateTimeFormatter.ofPattern(pattern).withZone(zone)
                .format(Instant.ofEpochMilli(cache.getLong("updated", 0)))
        } else ""
        return Display(cache.getString("total", "")!!,
            cache.getString("lines", "")!!.ifBlank { "No saved sessions" }, stamp)
    }
}

internal class DailyWidgetWorker(private val ctx: Context, private val inputData: PersistableBundle) {

    fun doWork(): JobOutcome {
        val user = inputData.getString("owner") ?: return JobOutcome.DONE
        val owner = NativeSession.owner(ctx)
        if (owner.current?.user != user || !DailyWidgets.installed(ctx)) return JobOutcome.DONE
        fun read(path: String): JSONArray {
            check(!Thread.currentThread().isInterrupted)
            val token = owner.requireLogin(user, Instant.now().epochSecond).access
            fun get(access: String) = JSONArray(LocalApi.request("/rest/v1/$path", JSONObject(), access, "GET"))
            return try {
                get(token)
            } catch (e: ApiFailure) {
                if (e.status != 401) throw e
                get(owner.requireLogin(user, Instant.now().epochSecond, token).access)
            }
        }

        val day = try {
            val profile = read("profiles?select=timezone&id=eq.$user").getJSONObject(0)
            val zone = ZoneId.of(profile.optString("timezone", "UTC").ifBlank { "UTC" })
            val result = StudyDay(Instant.now(), zone)
            val query = "study_sessions?select=subject,focus_seconds&user_id=eq.$user" +
                "&started_at=gte.${result.start}&started_at=lt.${result.end}&order=started_at,id"
            var offset = 0
            do {
                val page = read("$query&limit=500&offset=$offset")
                for (i in 0 until page.length()) {
                    val row = page.getJSONObject(i)
                    result.add(row.getString("subject"), row.getLong("focus_seconds"))
                }
                offset += page.length()
            } while (page.length() == 500)
            result
        } catch (e: Exception) {
            if (!Thread.currentThread().isInterrupted) Log.w("StudyTimer", "Daily refresh failed: " + e.javaClass.simpleName)
            null
        }
        synchronized(RoostWidgetStore.lock) {
            if (Thread.currentThread().isInterrupted || owner.current?.user != user || !DailyWidgets.installed(ctx)) {
                if (owner.current == null) RoostWidgetUpdater.updateAll(ctx)
                return JobOutcome.DONE
            }
            val now = Instant.now()
            if (day != null && now >= day.end) return JobOutcome.RETRY
            DailyWidgets.save(ctx, user, day, now)
            if (day != null) Log.i("StudyTimer", "Daily widgets refreshed")
            RoostWidgetUpdater.updateAll(ctx, dailyOnly = true)
        }
        return JobOutcome.DONE
    }
}
