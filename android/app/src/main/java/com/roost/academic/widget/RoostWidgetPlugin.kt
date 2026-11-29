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
    fun updateCredentials(call: PluginCall) {
        val userId = call.getString("userId")
        val userName = call.getString("userName")
        val token = call.getString("token")
        val supabaseUrl = call.getString("supabaseUrl")
        val supabaseAnonKey = call.getString("supabaseAnonKey")

        val context = context ?: run {
            call.reject("Context is null")
            return
        }

        RoostWidgetStore.saveCredentials(
            context = context,
            userId = userId,
            userName = userName,
            token = token,
            supabaseUrl = supabaseUrl,
            supabaseAnonKey = supabaseAnonKey
        )
        RoostWidgetStore.refreshAllWidgets(context)

        val res = JSObject().apply { put("success", true) }
        call.resolve(res)
    }

    @PluginMethod
    fun updateSessionState(call: PluginCall) {
        val status = call.getString("status") ?: "offline"
        val subject = call.getString("subject") ?: ""
        val sessionStart = call.getString("sessionStart")
        val breakStart = call.getString("breakStart")
        val accumulatedBreakSec = call.getLong("accumulatedBreakSec") ?: 0L
        val activityId = call.getString("activityId")

        val context = context ?: run {
            call.reject("Context is null")
            return
        }

        RoostWidgetStore.saveSessionState(
            context = context,
            status = status,
            subject = subject,
            sessionStart = sessionStart,
            breakStart = breakStart,
            accumulatedBreakSec = accumulatedBreakSec,
            activityId = activityId
        )

        val suggestedArr = call.getArray("suggestedSubjects")
        if (suggestedArr != null) {
            val list = mutableListOf<String>()
            for (i in 0 until suggestedArr.length()) {
                val s = suggestedArr.optString(i)
                if (!s.isNullOrBlank()) list.add(s)
            }
            if (list.isNotEmpty()) {
                RoostWidgetStore.saveSuggestedSubjects(context, list)
            }
        }

        if (status == "studying" || status == "coding" || status == "reading") {
            RoostWidgetStore.scheduleNextMinuteUpdate(context)
        } else {
            RoostWidgetStore.cancelTimerUpdate(context)
        }

        RoostWidgetStore.refreshAllWidgets(context)

        val res = JSObject().apply { put("success", true) }
        call.resolve(res)
    }

    @PluginMethod
    fun updateAnalytics(call: PluginCall) {
        val todayFocusSeconds = call.getLong("todayFocusSeconds") ?: 0L
        val streakDays = call.getInt("streakDays") ?: 0
        val breakdown = call.getArray("breakdown") ?: JSArray()

        val context = context ?: run {
            call.reject("Context is null")
            return
        }

        RoostWidgetStore.saveAnalytics(
            context = context,
            todayFocusSeconds = todayFocusSeconds,
            breakdownJson = breakdown.toString(),
            streakDays = streakDays
        )

        RoostWidgetStore.refreshAllWidgets(context)

        val res = JSObject().apply { put("success", true) }
        call.resolve(res)
    }

    @PluginMethod
    fun updateSuggestedSubjects(call: PluginCall) {
        val context = context ?: run {
            call.reject("Context is null")
            return
        }
        val suggestedArr = call.getArray("suggestedSubjects")
        if (suggestedArr != null) {
            val list = mutableListOf<String>()
            for (i in 0 until suggestedArr.length()) {
                val s = suggestedArr.optString(i)
                if (!s.isNullOrBlank()) list.add(s)
            }
            if (list.isNotEmpty()) {
                RoostWidgetStore.saveSuggestedSubjects(context, list)
                RoostWidgetStore.refreshAllWidgets(context)
            }
        }
        val res = JSObject().apply { put("success", true) }
        call.resolve(res)
    }

    @PluginMethod
    fun getWidgetSessionState(call: PluginCall) {
        val context = context ?: run {
            call.reject("Context is null")
            return
        }

        val res = JSObject().apply {
            put("userId", RoostWidgetStore.getUserId(context))
            put("status", RoostWidgetStore.getStatus(context))
            put("subject", RoostWidgetStore.getSubject(context))
            put("sessionStart", RoostWidgetStore.getSessionStartIso(context))
            put("breakStart", RoostWidgetStore.getBreakStartIso(context))
            put("accumulatedBreakSec", RoostWidgetStore.getAccumulatedBreakSec(context))
            put("elapsedFocusSeconds", RoostWidgetStore.getElapsedFocusSeconds(context))
            put("todayFocusSeconds", RoostWidgetStore.getTodayFocusSeconds(context))
            put("streakDays", RoostWidgetStore.getStreakDays(context))
            put("isAuthenticated", RoostWidgetStore.isAuthenticated(context))
        }

        call.resolve(res)
    }

    @PluginMethod
    fun getPendingFinalizedSession(call: PluginCall) {
        val context = context ?: run {
            call.reject("Context is null")
            return
        }
        val raw = RoostWidgetStore.getPendingFinalizedSession(context)
        val res = JSObject()
        if (raw.isNullOrBlank()) {
            res.put("hasPending", false)
        } else {
            res.put("hasPending", true)
            res.put("sessionJson", raw)
        }
        call.resolve(res)
    }

    @PluginMethod
    fun clearPendingFinalizedSession(call: PluginCall) {
        val context = context ?: run {
            call.reject("Context is null")
            return
        }
        RoostWidgetStore.clearPendingFinalizedSession(context)
        val res = JSObject().apply { put("success", true) }
        call.resolve(res)
    }
}

