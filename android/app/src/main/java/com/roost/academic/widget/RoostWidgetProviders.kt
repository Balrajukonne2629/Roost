package com.roost.academic.widget

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.SystemClock
import android.widget.RemoteViews
import com.roost.academic.MainActivity
import com.roost.academic.R
import java.time.Instant
import java.time.LocalDate
import org.json.JSONObject

internal fun RoostWidgetStore.target() =
    "roost://timer/$user/${state.optString("team")}/${active?.optString("session_id")}/${active?.optInt("seq")}"

internal object RoostWidgetUpdater {
    fun updateAll(context: Context) = synchronized(RoostWidgetStore.lock) {
        val manager = AppWidgetManager.getInstance(context)
        val user = NativeSession.owner(context).current?.user
        val store = user?.let { RoostWidgetStore(context, it) }
        val row = store?.active
        val subject = row?.optString("subject") ?: store?.state?.optString("subject", "Focus") ?: "Focus"
        val now = System.currentTimeMillis()
        val paused = row?.optString("state") == "break"
        val elapsed = if (row == null) 0L else {
            val end = if (paused) Instant.parse(row.getString("state_since")).toEpochMilli() else now
            val breaks = row.getString("breaks").split(":")
            val duration = (breaks[0].toLong() * 3600 + breaks[1].toLong() * 60 + breaks[2].toDouble()) * 1000
            (end - Instant.parse(row.getString("started_at")).toEpochMilli() - duration.toLong())
                .coerceIn(0, 21600000)
        }
        val message = when {
            store == null -> "Sign in required"
            store.pending != null -> store.state.optString("message")
            store.state.optString("team").isBlank() -> "Select a team in Roost"
            store.state.optString("message").isNotBlank() -> store.state.optString("message")
            RoostWidgetStore.legacy(context, store.user) -> "Old timer unsynced - review"
            paused -> "On break"
            else -> ""
        }
        val open = PendingIntent.getActivity(context, 100, Intent(context, MainActivity::class.java),
            PendingIntent.FLAG_IMMUTABLE)
        fun action(name: String): PendingIntent {
            if (store == null || store.state.optString("team").isBlank()) return open
            val intent = Intent(context, RoostFocusWidget::class.java)
                .setAction(name).setData(Uri.parse(store.target()))
            return PendingIntent.getBroadcast(context, 0, intent, PendingIntent.FLAG_IMMUTABLE)
        }
        fun render(provider: Class<*>, layout: Int, fill: RemoteViews.() -> Unit) {
            val ids = manager.getAppWidgetIds(ComponentName(context, provider))
            if (ids.isEmpty()) return
            val views = RemoteViews(context.packageName, layout)
            views.setOnClickPendingIntent(R.id.widget_root, open)
            views.fill()
            manager.updateAppWidget(ids, views)
        }
        render(RoostFocusWidget::class.java, R.layout.widget_focus) {
            setTextViewText(R.id.focus_subject, subject)
            setTextViewText(R.id.focus_message, message)
            setChronometer(R.id.focus_elapsed, SystemClock.elapsedRealtime() - elapsed, null,
                row != null && !paused && elapsed < 21600000)
            setOnClickPendingIntent(R.id.focus_subject, action("SUBJECT"))
            setOnClickPendingIntent(R.id.btn_primary, action("START"))
            setOnClickPendingIntent(R.id.btn_stop, action("STOP"))
            setBoolean(R.id.btn_primary, "setEnabled", row == null && store?.pending == null)
            setBoolean(R.id.btn_stop, "setEnabled", row != null && store?.pending == null)
        }
        fun duration(seconds: Long) = when {
            seconds < 60 -> seconds.toString() + "s"
            seconds < 3600 -> (seconds / 60).toString() + "m"
            else -> (seconds / 3600).toString() + "h " + seconds / 60 % 60 + "m"
        }
        // Existing summary widgets only read owner-matched snapshots.
        val legacy = context.getSharedPreferences("roost_widget_store", Context.MODE_PRIVATE)
        val sameDay = user != null && legacy.getString("owner_user_id", "") == user &&
            legacy.getString("today_date", "") == LocalDate.now().toString()
        render(RoostCurrentSessionWidget::class.java, R.layout.widget_current_session) {
            setTextViewText(R.id.cs_subject, if (row == null) "Idle" else subject)
            setTextViewText(R.id.cs_status, message.ifEmpty { row?.let { it.optString("state") + " - " + duration(elapsed / 1000) } ?: "Idle" })
        }
        render(RoostTodayWidget::class.java, R.layout.widget_today) {
            val saved = if (sameDay) legacy.getLong("today_focus_sec", 0) else 0L
            setTextViewText(R.id.today_total, if (user == null) "Sign in" else duration(saved + elapsed / 1000))
        }
        render(RoostBreakdownWidget::class.java, R.layout.widget_breakdown) {
            val totals = if (sameDay) runCatching {
                JSONObject(legacy.getString("breakdown_json", "{}")!!)
            }.getOrNull() else null
            val lines = totals?.keys()?.asSequence()?.sortedByDescending { totals.optLong(it) }
                ?.take(4)?.joinToString("\n") { it + " - " + duration(totals.optLong(it)) }
            setTextViewText(R.id.breakdown_body, lines?.ifEmpty { "Open Roost" } ?: "Open Roost")
        }
    }
}

open class SnapshotWidget : AppWidgetProvider() {
    override fun onUpdate(context: Context, manager: AppWidgetManager, ids: IntArray) =
        WidgetSync.restore(context)
}

class RoostFocusWidget : SnapshotWidget() {
    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action in listOf("START", "STOP", "SUBJECT")) WidgetSync.tap(context, intent)
        else super.onReceive(context, intent)
    }
}

class RoostCurrentSessionWidget : SnapshotWidget()
class RoostTodayWidget : SnapshotWidget()
class RoostBreakdownWidget : SnapshotWidget()
