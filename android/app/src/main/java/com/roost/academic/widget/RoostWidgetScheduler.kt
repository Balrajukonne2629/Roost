package com.roost.academic.widget

import android.app.AlarmManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.os.Build
import android.util.Log

object RoostWidgetScheduler {
    private const val TAG = "RoostWidgetScheduler"
    const val ACTION_MINUTE_TICK = "com.roost.academic.widget.ACTION_MINUTE_TICK"

    private fun tickPendingIntent(context: Context): PendingIntent {
        val intent = Intent(context, RoostWidgetTickReceiver::class.java).apply {
            action = ACTION_MINUTE_TICK
        }
        return PendingIntent.getBroadcast(
            context,
            4001,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
    }

    fun scheduleNextTickIfActive(context: Context) {
        val snap = RoostWidgetStore.read(context)
        val am = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
        val pi = tickPendingIntent(context)
        if (snap.status == "idle") {
            am.cancel(pi)
            return
        }
        val triggerAt = System.currentTimeMillis() + 60_000L
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S && !am.canScheduleExactAlarms()) {
                // Exact alarm permission denied; fall back gracefully (B-142)
                am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAt, pi)
            } else {
                am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAt, pi)
            }
        } catch (e: SecurityException) {
            Log.e(TAG, "Exact alarm denied, falling back to inexact alarm", e)
            am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAt, pi)
        } catch (e: Exception) {
            Log.e(TAG, "Failed to schedule widget tick", e)
        }
    }
}

class RoostWidgetTickReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        RoostWidgetUpdater.updateAll(context)
        RoostWidgetScheduler.scheduleNextTickIfActive(context)
    }
}

class RoostWidgetBootReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action == Intent.ACTION_BOOT_COMPLETED ||
            intent.action == Intent.ACTION_MY_PACKAGE_REPLACED
        ) {
            RoostWidgetUpdater.updateAll(context)
            RoostWidgetScheduler.scheduleNextTickIfActive(context)
        }
    }
}
