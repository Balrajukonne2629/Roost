package com.roost.academic.widget

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.util.Log
import android.widget.RemoteViews
import com.roost.academic.MainActivity
import com.roost.academic.R

object RoostWidgetUpdater {
    private const val TAG = "RoostWidgetUpdater"
    const val ACTION_PRIMARY = "com.roost.academic.widget.ACTION_PRIMARY"
    const val ACTION_STOP = "com.roost.academic.widget.ACTION_STOP"
    const val ACTION_CHIP = "com.roost.academic.widget.ACTION_CHIP"
    const val EXTRA_SUBJECT = "extra_subject"

    private fun openAppIntent(context: Context): PendingIntent {
        val intent = Intent(context, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP
        }
        return PendingIntent.getActivity(
            context,
            100,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
    }

    private fun actionIntent(context: Context, action: String, reqCode: Int, subject: String? = null): PendingIntent {
        val intent = Intent(context, RoostFocusWidget::class.java).apply {
            this.action = action
            if (subject != null) putExtra(EXTRA_SUBJECT, subject)
        }
        return PendingIntent.getBroadcast(
            context,
            reqCode,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
    }

    fun updateAll(context: Context) {
        try {
            val mgr = AppWidgetManager.getInstance(context)
            val nowMs = System.currentTimeMillis()
            var snap = RoostWidgetStore.read(context)
            if (snap.status == "break" && WidgetBreak(snap.activeBreakStartMs, nowMs).expired) {
                RoostWidgetStore.stopFromWidget(context, nowMs)
                snap = RoostWidgetStore.read(context)
            }
            val focusSec = RoostWidgetStore.computeFocusSeconds(snap, nowMs)
            val openPi = openAppIntent(context)

            // 1. Focus Widget
            val focusIds = mgr.getAppWidgetIds(ComponentName(context, RoostFocusWidget::class.java))
            for (id in focusIds) {
                val views = RemoteViews(context.packageName, R.layout.widget_focus)
                val displaySubj = if (snap.status == "idle") snap.selectedIdleSubject else snap.runningSubject
                views.setTextViewText(R.id.focus_subject, displaySubj)
                views.setTextViewText(
                    R.id.focus_elapsed,
                    when (snap.status) {
                        "idle" -> "Idle"
                        "break" -> "On break"
                        else -> RoostWidgetStore.formatDurationShort(focusSec)
                    }
                )
                views.setTextViewText(
                    R.id.btn_primary,
                    when (snap.status) {
                        "running" -> "Take a break"
                        "break" -> "Resume"
                        else -> "Start"
                    }
                )
                views.setOnClickPendingIntent(R.id.btn_primary, actionIntent(context, ACTION_PRIMARY, 201))
                views.setOnClickPendingIntent(R.id.btn_stop, actionIntent(context, ACTION_STOP, 202))
                views.setOnClickPendingIntent(R.id.widget_root, openPi)

                val chipIds = listOf(R.id.chip_1, R.id.chip_2, R.id.chip_3)
                chipIds.forEachIndexed { idx, viewId ->
                    val label = snap.subjects.getOrElse(idx) { "Focus" }
                    views.setTextViewText(viewId, label)
                    views.setOnClickPendingIntent(viewId, actionIntent(context, ACTION_CHIP, 300 + idx, label))
                }
                mgr.updateAppWidget(id, views)
            }

            // 2. Current Session Widget
            val csIds = mgr.getAppWidgetIds(ComponentName(context, RoostCurrentSessionWidget::class.java))
            for (id in csIds) {
                val views = RemoteViews(context.packageName, R.layout.widget_current_session)
                views.setTextViewText(R.id.cs_subject, if (snap.status == "idle") "Idle" else snap.runningSubject)
                views.setTextViewText(
                    R.id.cs_status,
                    if (snap.status == "idle") "No active session"
                    else "${snap.status} · ${RoostWidgetStore.formatDurationShort(focusSec)}"
                )
                views.setOnClickPendingIntent(R.id.widget_root, openPi)
                mgr.updateAppWidget(id, views)
            }

            // 3. Today Summary Widget
            val todayIds = mgr.getAppWidgetIds(ComponentName(context, RoostTodayWidget::class.java))
            for (id in todayIds) {
                val views = RemoteViews(context.packageName, R.layout.widget_today)
                val totalWithLive = snap.todayFocusSec + focusSec
                views.setTextViewText(R.id.today_total, RoostWidgetStore.formatDurationShort(totalWithLive))
                views.setOnClickPendingIntent(R.id.widget_root, openPi)
                mgr.updateAppWidget(id, views)
            }

            // 4. Breakdown Widget
            val bdIds = mgr.getAppWidgetIds(ComponentName(context, RoostBreakdownWidget::class.java))
            for (id in bdIds) {
                val views = RemoteViews(context.packageName, R.layout.widget_breakdown)
                val lines = snap.breakdown.entries
                    .sortedByDescending { it.value }
                    .take(4)
                    .joinToString("\n") { "${it.key}: ${RoostWidgetStore.formatDurationShort(it.value)}" }
                views.setTextViewText(R.id.breakdown_body, lines.ifEmpty { "No sessions today" })
                views.setOnClickPendingIntent(R.id.widget_root, openPi)
                mgr.updateAppWidget(id, views)
            }
        } catch (e: Exception) {
            Log.e(TAG, "Failed to update widgets", e)
        }
    }
}

class RoostFocusWidget : AppWidgetProvider() {
    override fun onUpdate(context: Context, appWidgetManager: AppWidgetManager, appWidgetIds: IntArray) {
        RoostWidgetUpdater.updateAll(context)
    }

    override fun onReceive(context: Context, intent: Intent) {
        super.onReceive(context, intent)
        when (intent.action) {
            RoostWidgetUpdater.ACTION_PRIMARY -> {
                val snap = RoostWidgetStore.read(context)
                when (snap.status) {
                    "idle" -> RoostWidgetStore.startFromWidget(context)
                    "running" -> RoostWidgetStore.takeBreak(context)
                    "break" -> RoostWidgetStore.resume(context)
                }
                RoostWidgetUpdater.updateAll(context)
                RoostWidgetScheduler.scheduleNextTickIfActive(context)
            }
            RoostWidgetUpdater.ACTION_STOP -> {
                RoostWidgetStore.stopFromWidget(context)
                RoostWidgetUpdater.updateAll(context)
                RoostWidgetScheduler.scheduleNextTickIfActive(context)
            }
            RoostWidgetUpdater.ACTION_CHIP -> {
                val subj = intent.getStringExtra(RoostWidgetUpdater.EXTRA_SUBJECT)
                RoostWidgetStore.selectIdleSubject(context, subj ?: "Focus")
                RoostWidgetUpdater.updateAll(context)
            }
        }
    }
}

class RoostCurrentSessionWidget : AppWidgetProvider() {
    override fun onUpdate(context: Context, appWidgetManager: AppWidgetManager, appWidgetIds: IntArray) {
        RoostWidgetUpdater.updateAll(context)
    }
}

class RoostTodayWidget : AppWidgetProvider() {
    override fun onUpdate(context: Context, appWidgetManager: AppWidgetManager, appWidgetIds: IntArray) {
        RoostWidgetUpdater.updateAll(context)
    }
}

class RoostBreakdownWidget : AppWidgetProvider() {
    override fun onUpdate(context: Context, appWidgetManager: AppWidgetManager, appWidgetIds: IntArray) {
        RoostWidgetUpdater.updateAll(context)
    }
}
