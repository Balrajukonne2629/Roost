package com.roost.academic.widget

import android.content.Context
import android.content.SharedPreferences
import android.util.Log
import org.json.JSONArray
import org.json.JSONObject
import java.time.LocalDate
import java.util.UUID
import kotlin.math.max
import kotlin.math.min

data class WidgetSnapshot(
    val status: String,
    val sessionId: String,
    val startedAtMs: Long,
    val accumulatedBreakMs: Long,
    val activeBreakStartMs: Long,
    val breakCount: Int,
    val runningSubject: String,
    val selectedIdleSubject: String,
    val subjects: List<String>,
    val todayFocusSec: Long,
    val breakdown: Map<String, Long>
)

object RoostWidgetStore {
    private const val PREFS = "roost_widget_store"
    private const val TAG = "RoostWidgetStore"
    private const val MAX_FOCUS_SEC = 21_600L

    private fun prefs(context: Context): SharedPreferences =
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

    fun normalizeSubject(raw: String?): String {
        val cleaned = raw?.trim()?.replace(Regex("\\s+"), " ") ?: ""
        return cleaned.ifEmpty { "Focus" }
    }

    fun formatDurationShort(sec: Long): String {
        val safe = max(0L, sec)
        if (safe < 60L) return "${safe}s"
        val mins = safe / 60L
        val hrs = mins / 60L
        val remMins = mins % 60L
        return if (hrs > 0L) "${hrs}h ${remMins}m" else "${mins}m"
    }

    fun ensureTodayReset(context: Context) {
        val p = prefs(context)
        val today = LocalDate.now().toString()
        val storedDate = p.getString("today_date", "")
        if (storedDate != today) {
            p.edit()
                .putString("today_date", today)
                .putLong("today_focus_sec", 0L)
                .putString("breakdown_json", "{}")
                .apply()
        }
    }

    fun computeFocusSeconds(snap: WidgetSnapshot, nowMs: Long): Long {
        if (snap.status == "idle" || snap.startedAtMs <= 0L || nowMs <= snap.startedAtMs) return 0L
        val activeBreakMs = if (snap.status == "break" && snap.activeBreakStartMs > 0L && nowMs > snap.activeBreakStartMs) {
            nowMs - snap.activeBreakStartMs
        } else {
            0L
        }
        val netMs = max(0L, nowMs - snap.startedAtMs - snap.accumulatedBreakMs - activeBreakMs)
        return min(MAX_FOCUS_SEC, netMs / 1000L)
    }

    fun read(context: Context): WidgetSnapshot {
        ensureTodayReset(context)
        val p = prefs(context)
        val subjectsRaw = p.getString("subjects_csv", "Focus,DBMS,OS") ?: "Focus,DBMS,OS"
        val subjects = subjectsRaw.split(",").map { normalizeSubject(it) }.distinct().take(3)
        val breakdownObj = try {
            JSONObject(p.getString("breakdown_json", "{}") ?: "{}")
        } catch (e: Exception) {
            Log.e(TAG, "Failed to parse breakdown_json", e)
            JSONObject()
        }
        val breakdown = mutableMapOf<String, Long>()
        for (k in breakdownObj.keys()) {
            breakdown[k] = breakdownObj.optLong(k, 0L)
        }
        return WidgetSnapshot(
            status = p.getString("status", "idle") ?: "idle",
            sessionId = p.getString("session_id", "") ?: "",
            startedAtMs = p.getLong("started_at_ms", 0L),
            accumulatedBreakMs = p.getLong("accumulated_break_ms", 0L),
            activeBreakStartMs = p.getLong("active_break_start_ms", 0L),
            breakCount = p.getInt("break_count", 0),
            runningSubject = normalizeSubject(p.getString("running_subject", "Focus")),
            selectedIdleSubject = normalizeSubject(p.getString("selected_idle_subject", "Focus")),
            subjects = subjects.ifEmpty { listOf("Focus", "DBMS", "OS") },
            todayFocusSec = p.getLong("today_focus_sec", 0L),
            breakdown = breakdown
        )
    }

    fun selectIdleSubject(context: Context, subject: String) {
        // Idle selection never mutates running_subject (B-145)
        prefs(context).edit().putString("selected_idle_subject", normalizeSubject(subject)).apply()
    }

    fun startFromWidget(context: Context, nowMs: Long = System.currentTimeMillis()) {
        val snap = read(context)
        if (snap.status != "idle") return
        val subj = snap.selectedIdleSubject
        val sessionId = UUID.nameUUIDFromBytes("roost:widget:$nowMs:$subj".toByteArray()).toString()
        prefs(context).edit()
            .putString("status", "running")
            .putBoolean("started_by_widget", true)
            .putString("session_id", sessionId)
            .putLong("started_at_ms", nowMs)
            .putLong("accumulated_break_ms", 0L)
            .putLong("active_break_start_ms", 0L)
            .putInt("break_count", 0)
            .putString("running_subject", subj)
            .apply()
    }

    fun takeBreak(context: Context, nowMs: Long = System.currentTimeMillis()) {
        val snap = read(context)
        if (snap.status != "running") return
        prefs(context).edit()
            .putString("status", "break")
            .putLong("active_break_start_ms", nowMs)
            .putInt("break_count", snap.breakCount + 1)
            .apply()
    }

    fun resume(context: Context, nowMs: Long = System.currentTimeMillis()) {
        val snap = read(context)
        if (snap.status != "break") return
        val active = WidgetBreak(snap.activeBreakStartMs, nowMs)
        if (active.expired) return stopFromWidget(context, active.endMs)
        val addedBreak = active.durationMs
        prefs(context).edit()
            .putString("status", "running")
            .putLong("accumulated_break_ms", snap.accumulatedBreakMs + addedBreak)
            .putLong("active_break_start_ms", 0L)
            .apply()
    }

    fun stopFromWidget(context: Context, nowMs: Long = System.currentTimeMillis()) {
        val snap = read(context)
        if (snap.status == "idle" || snap.sessionId.isEmpty()) return
        val active = WidgetBreak(if (snap.status == "break") snap.activeBreakStartMs else 0L, nowMs)
        val focusSec = max(1L, computeFocusSeconds(snap, active.endMs))
        val totalBreakSec = (snap.accumulatedBreakMs + active.durationMs) / 1000L

        val queue = readPendingStops(context)
        val p = prefs(context)
        val item = JSONObject().apply {
            put("id", snap.sessionId)
            put("user_id", p.getString("owner_user_id", "") ?: "")
            put("team_id", p.getString("owner_team_id", "") ?: "")
            put("subject", snap.runningSubject)
            put("started_at_ms", snap.startedAtMs)
            put("ended_at_ms", active.endMs)
            put("focus_seconds", focusSec)
            put("break_seconds", totalBreakSec)
            put("break_count", snap.breakCount)
        }
        queue.put(item)

        val newToday = snap.todayFocusSec + focusSec
        val breakdownObj = JSONObject(snap.breakdown.toMap())
        val prevSubjSec = breakdownObj.optLong(snap.runningSubject, 0L)
        breakdownObj.put(snap.runningSubject, prevSubjSec + focusSec)

        prefs(context).edit()
            .putString("status", "idle")
            .putString("session_id", "")
            .putLong("started_at_ms", 0L)
            .putLong("accumulated_break_ms", 0L)
            .putLong("active_break_start_ms", 0L)
            .putInt("break_count", 0)
            .putLong("today_focus_sec", newToday)
            .putString("breakdown_json", breakdownObj.toString())
            .putString("pending_stops_json", queue.toString())
            .apply()
    }

    fun readPendingStops(context: Context): JSONArray {
        val raw = prefs(context).getString("pending_stops_json", "[]") ?: "[]"
        return try {
            JSONArray(raw)
        } catch (e: Exception) {
            Log.e(TAG, "Failed to parse pending_stops_json", e)
            JSONArray()
        }
    }

    fun ackPendingStop(context: Context, id: String) {
        val arr = readPendingStops(context)
        val next = JSONArray()
        for (i in 0 until arr.length()) {
            val obj = arr.optJSONObject(i) ?: continue
            if (obj.optString("id") != id) next.put(obj)
        }
        prefs(context).edit().putString("pending_stops_json", next.toString()).apply()
    }

    fun syncFromApp(
        context: Context,
        status: String,
        sessionId: String,
        startedAtMs: Long,
        accumulatedBreakMs: Long,
        activeBreakStartMs: Long,
        breakCount: Int,
        runningSubject: String,
        subjects: List<String>,
        todayFocusSec: Long,
        userId: String = "",
        teamId: String = ""
    ) {
        ensureTodayReset(context)
        // A cold app launch can precede the next widget alarm.
        val current = read(context)
        if (current.status == "break") {
            val active = WidgetBreak(current.activeBreakStartMs, System.currentTimeMillis())
            if (active.expired) {
                stopFromWidget(context, active.endMs)
                if (current.sessionId == sessionId) return
            } else if (status == "idle" && current.sessionId != "" &&
                prefs(context).getString("owner_user_id", "") == userId &&
                prefs(context).getString("owner_team_id", "") == teamId &&
                prefs(context).getBoolean("started_by_widget", false)) {
                return
            }
        }
        val edit = prefs(context).edit()
            .putBoolean("started_by_widget", false)
            .putString("status", status)
            .putString("session_id", sessionId)
            .putLong("started_at_ms", startedAtMs)
            .putLong("accumulated_break_ms", accumulatedBreakMs)
            .putLong("active_break_start_ms", activeBreakStartMs)
            .putInt("break_count", breakCount)
            .putString("running_subject", normalizeSubject(runningSubject))
            .putLong("today_focus_sec", max(0L, todayFocusSec))
            .putString("owner_user_id", userId)
            .putString("owner_team_id", teamId)
        if (subjects.isNotEmpty()) {
            edit.putString("subjects_csv", subjects.take(3).joinToString(",") { normalizeSubject(it) })
        }
        edit.apply()
    }
}
