package com.roost.academic.widget

import android.app.Notification
import android.app.NotificationManager
import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.SystemClock
import android.view.View
import android.widget.RemoteViews
import com.roost.academic.MainActivity
import com.roost.academic.R
import java.time.Instant
import com.roost.academic.BuildConfig

internal fun RoostWidgetStore.target() =
    "${BuildConfig.APPLICATION_ID}://timer/$user/${state.optString("team")}/${active?.optString("session_id")}/${active?.optInt("seq")}"

internal object RoostWidgetUpdater {
    private const val CHECKPOINT_ID = 2_100_000_001
    private val previous = mutableMapOf<Int, Map<String, Any?>>()

    fun forget(ids: IntArray) = synchronized(RoostWidgetStore.lock) {
        ids.forEach { previous.remove(it) }
    }

    // A launcher request needs a complete baseline for the requested IDs.
    // Subsequent events only send the changed RemoteViews actions.
    fun updateAll(context: Context, requested: Class<*>? = null, requestedIds: IntArray? = null,
                  dailyOnly: Boolean = false) = synchronized(RoostWidgetStore.lock) {
        val manager = AppWidgetManager.getInstance(context)
        val user = NativeSession.owner(context).current?.user
        val store = user?.let { RoostWidgetStore(context, it) }
        val row = store?.active?.takeUnless { store.stopped(it.optString("session_id")) }
        if (requested == null && !dailyOnly) try {
            // Only replace Roost's checkpoint, never a scheduled task reminder.
            val notifications = context.getSystemService(NotificationManager::class.java)
            val checkpoint = notifications?.activeNotifications?.firstOrNull { it.id == CHECKPOINT_ID }
            val showingIdle = checkpoint?.notification?.extras?.getCharSequence(Notification.EXTRA_TITLE) == "Idle"
            if (checkpoint != null && row != null && showingIdle) {
                notifications.cancel(CHECKPOINT_ID)
            } else if (checkpoint != null && row == null && !showingIdle) {
                val idle = Notification.Builder(context, checkpoint.notification.channelId)
                    .setSmallIcon(checkpoint.notification.smallIcon)
                    .setContentTitle("Idle").setContentText("No active session")
                    .setOnlyAlertOnce(true).setAutoCancel(true).build()
                notifications.notify(checkpoint.id, idle)
            }
        } catch (_: SecurityException) {
            // Notification permission can be revoked independently of widget access.
        }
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
            store.pending != null -> (if (store.pending?.isStop == true) "Idle · " else "") +
                store.state.optString("message")
            store.state.has("failure") -> store.state.getString("failure")
            store.state.optString("team").isBlank() -> "Select a team in Roost"
            store.state.optString("message").isNotBlank() -> store.state.optString("message")
            RoostWidgetStore.legacy(context, store.user) -> "Old timer unsynced - review"
            paused -> "On break"
            row == null -> "Idle"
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
        fun render(provider: Class<*>, layout: Int, fill: WidgetPatch.() -> Unit) {
            if (requested != null && requested != provider) return
            val daily = layout == R.layout.widget_today || layout == R.layout.widget_breakdown
            if (dailyOnly && !daily) return
            val ids = requestedIds ?: manager.getAppWidgetIds(ComponentName(context, provider))
            for (id in ids) {
                val old = if (requested == null) previous[id] else null
                val views = RemoteViews(context.packageName, layout)
                val patch = WidgetPatch(old, views)
                patch.fill()
                if (old == null) {
                    views.setOnClickPendingIntent(R.id.widget_root, open)
                    manager.updateAppWidget(id, views)
                } else if (patch.values != old) {
                    manager.partiallyUpdateAppWidget(id, views)
                } else continue
                if (BuildConfig.DEBUG) android.util.Log.i("StudyTimer",
                    provider.simpleName + if (old == null) " full" else " partial")
                previous[id] = patch.values
            }
        }
        render(RoostFocusWidget::class.java, R.layout.widget_focus) {
            text(R.id.focus_subject, subject)
            text(R.id.focus_message, message)
            val fixed = TimerCommand.fixedClock(row != null, paused, elapsed)
            change("clock", fixed ?: row?.let { listOf(it.optString("session_id"), it.optString("started_at"),
                it.optString("breaks"), it.optString("state_since")) }) {
                setViewVisibility(R.id.focus_fixed, if (fixed == null) View.GONE else View.VISIBLE)
                setViewVisibility(R.id.focus_elapsed, if (fixed == null) View.VISIBLE else View.GONE)
                if (fixed != null) setTextViewText(R.id.focus_fixed, fixed)
                setChronometer(R.id.focus_elapsed, SystemClock.elapsedRealtime() - elapsed, null, fixed == null)
            }
            val primary = when {
                store?.pending?.action == Action.START -> "Starting…"
                row == null -> "Start"
                paused -> "Resume"
                else -> "Break"
            }
            text(R.id.btn_primary, primary)
            change("actions", store?.target() to primary) {
                setOnClickPendingIntent(R.id.focus_subject, action("SUBJECT"))
                setOnClickPendingIntent(R.id.btn_primary, action(primary.uppercase()))
                setOnClickPendingIntent(R.id.btn_stop, action("STOP"))
            }
            enabled(R.id.btn_primary, store?.pending == null)
            enabled(R.id.btn_stop, row != null && store?.pending == null)
        }
        render(RoostCurrentSessionWidget::class.java, R.layout.widget_current_session) {
            text(R.id.cs_subject, if (row == null) "Idle" else subject)
            text(R.id.cs_status, when {
                user == null -> "Sign in required"
                row == null -> "No active session"
                paused -> "On break"
                else -> "Studying"
            })
        }
        if (requested == RoostFocusWidget::class.java ||
            requested == RoostCurrentSessionWidget::class.java) return@synchronized
        val daily = DailyWidgets.display(context, user, now)
        fun heading(label: Int): String {
            val title = daily.stamp.ifEmpty { context.getString(label) }
            return if (user != null && row == null) "$title · Idle" else title
        }
        render(RoostTodayWidget::class.java, R.layout.widget_today) {
            text(R.id.today_heading, heading(R.string.widget_today_label))
            text(R.id.today_total, daily.total)
        }
        render(RoostBreakdownWidget::class.java, R.layout.widget_breakdown) {
            text(R.id.breakdown_heading, heading(R.string.widget_breakdown_label))
            text(R.id.breakdown_body, daily.lines)
        }
    }
}

private class WidgetPatch(private val old: Map<String, Any?>?, private val views: RemoteViews) {
    val values = mutableMapOf<String, Any?>()
    fun change(key: String, value: Any?, apply: RemoteViews.() -> Unit) {
        values[key] = value
        if (old == null || old[key] != value) views.apply()
    }
    fun text(id: Int, value: String) = change("text:$id", value) { setTextViewText(id, value) }
    fun enabled(id: Int, value: Boolean) = change("enabled:$id", value) { setBoolean(id, "setEnabled", value) }
}

open class SnapshotWidget : AppWidgetProvider() {
    override fun onUpdate(context: Context, manager: AppWidgetManager, ids: IntArray) {
        // A launcher redraw must never enqueue work or refresh another provider.
        RoostWidgetUpdater.updateAll(context, javaClass, ids)
    }

    override fun onDeleted(context: Context, ids: IntArray) = RoostWidgetUpdater.forget(ids)

    override fun onEnabled(context: Context) {
        if (this is RoostTodayWidget || this is RoostBreakdownWidget) DailyWidgets.refresh(context)
    }

    override fun onDisabled(context: Context) {
        if (!DailyWidgets.installed(context)) DailyWidgets.scheduleDay(context, null)
    }
}

class RoostFocusWidget : SnapshotWidget() {
    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action in listOf("START", "BREAK", "RESUME", "STOP", "SUBJECT")) WidgetSync.tap(context, intent, this)
        else super.onReceive(context, intent)
    }
}

class RoostCurrentSessionWidget : SnapshotWidget()
class RoostTodayWidget : SnapshotWidget()
class RoostBreakdownWidget : SnapshotWidget()
