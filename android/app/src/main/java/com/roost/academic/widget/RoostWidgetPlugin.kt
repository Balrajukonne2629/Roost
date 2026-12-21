package com.roost.academic.widget

import com.getcapacitor.JSArray
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin

@CapacitorPlugin(name = "RoostWidget")
class RoostWidgetPlugin : Plugin() {
    @PluginMethod
    fun syncState(call: PluginCall) {
        val status = call.getString("status", "idle") ?: "idle"
        val sessionId = call.getString("sessionId", "") ?: ""
        val startedAtMs = call.getLong("startedAtMs", 0L) ?: 0L
        val accumulatedBreakMs = call.getLong("accumulatedBreakMs", 0L) ?: 0L
        val activeBreakStartMs = call.getLong("activeBreakStartMs", 0L) ?: 0L
        val breakCount = call.getInt("breakCount", 0) ?: 0
        val runningSubject = call.getString("runningSubject", "Focus") ?: "Focus"
        val todayFocusSec = call.getLong("todayFocusSec", 0L) ?: 0L
        val userId = call.getString("userId", "") ?: ""
        val teamId = call.getString("teamId", "") ?: ""

        val subjectsArr = call.getArray("subjects", JSArray()) ?: JSArray()
        val subjects = mutableListOf<String>()
        for (i in 0 until subjectsArr.length()) {
            subjects.add(subjectsArr.optString(i, "Focus"))
        }

        RoostWidgetStore.syncFromApp(
            context,
            status,
            sessionId,
            startedAtMs,
            accumulatedBreakMs,
            activeBreakStartMs,
            breakCount,
            runningSubject,
            subjects,
            todayFocusSec,
            userId,
            teamId
        )
        RoostWidgetUpdater.updateAll(context)
        RoostWidgetScheduler.scheduleNextTickIfActive(context)
        call.resolve()
    }

    @PluginMethod
    fun drainPendingStops(call: PluginCall) {
        // Resolve a missed alarm before returning pending stops on foreground.
        RoostWidgetUpdater.updateAll(context)
        val ret = JSObject()
        ret.put("items", RoostWidgetStore.readPendingStops(context))
        call.resolve(ret)
    }

    @PluginMethod
    fun ackPendingStop(call: PluginCall) {
        val id = call.getString("id", "") ?: ""
        if (id.isNotEmpty()) {
            RoostWidgetStore.ackPendingStop(context, id)
        }
        call.resolve()
    }
}
