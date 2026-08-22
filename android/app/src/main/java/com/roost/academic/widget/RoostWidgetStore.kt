package com.roost.academic.widget

import android.content.Context
import android.content.SharedPreferences
import androidx.glance.appwidget.updateAll
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import org.json.JSONArray
import org.json.JSONObject
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.TimeZone

data class BreakdownItem(
    val name: String,
    val totalFocusSeconds: Long,
    val sessionCount: Int,
    val percent: Int
)

object RoostWidgetStore {
    private const val PREFS_NAME = "roost_widget_preferences"

    // Auth Keys
    private const val KEY_USER_ID = "user_id"
    private const val KEY_USER_NAME = "user_name"
    private const val KEY_AUTH_TOKEN = "auth_token"
    private const val KEY_SUPABASE_URL = "supabase_url"
    private const val KEY_SUPABASE_ANON_KEY = "supabase_anon_key"

    // Session Keys
    private const val KEY_SESSION_STATUS = "session_status" // "offline", "online", "studying", "coding", "reading", "paused", "break"
    private const val KEY_SESSION_SUBJECT = "session_subject"
    private const val KEY_SESSION_START = "session_start" // ISO 8601 string
    private const val KEY_BREAK_START = "break_start" // ISO 8601 string
    private const val KEY_ACCUMULATED_BREAK_SEC = "accumulated_break_sec"
    private const val KEY_ACTIVITY_ID = "activity_id"
    private const val KEY_SUGGESTED_SUBJECTS = "suggested_subjects"

    // Analytics Keys
    private const val KEY_TODAY_FOCUS_SECONDS = "today_focus_seconds"
    private const val KEY_TODAY_BREAKDOWN_JSON = "today_breakdown_json"
    private const val KEY_STREAK_DAYS = "streak_days"
    private const val KEY_LAST_SYNC_TIMESTAMP = "last_sync_timestamp"

    private fun getPrefs(context: Context): SharedPreferences {
        return context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
    }

    private val isoFormat: SimpleDateFormat
        get() {
            val format = SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", Locale.US)
            format.timeZone = TimeZone.getTimeZone("UTC")
            return format
        }

    fun parseIsoToMillis(isoString: String?): Long {
        if (isoString.isNullOrBlank()) return 0L
        return try {
            isoFormat.parse(isoString)?.time ?: 0L
        } catch (e: Exception) {
            try {
                val fallback = SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss'Z'", Locale.US)
                fallback.timeZone = TimeZone.getTimeZone("UTC")
                fallback.parse(isoString)?.time ?: 0L
            } catch (e2: Exception) {
                0L
            }
        }
    }

    fun nowIso(): String {
        return isoFormat.format(Date())
    }

    // --- Authentication & User ---
    fun saveCredentials(
        context: Context,
        userId: String?,
        userName: String?,
        token: String? = null,
        supabaseUrl: String? = null,
        supabaseAnonKey: String? = null
    ) {
        getPrefs(context).edit().apply {
            putString(KEY_USER_ID, userId)
            putString(KEY_USER_NAME, userName)
            // Strip sensitive credentials to protect storage
            remove(KEY_AUTH_TOKEN)
            remove(KEY_SUPABASE_ANON_KEY)
            if (!supabaseUrl.isNullOrBlank()) {
                putString(KEY_SUPABASE_URL, supabaseUrl)
            }
            apply()
        }
    }

    fun getUserId(context: Context): String? = getPrefs(context).getString(KEY_USER_ID, null)
    fun getUserName(context: Context): String = getPrefs(context).getString(KEY_USER_NAME, "") ?: ""
    fun getAuthToken(context: Context): String? = getPrefs(context).getString(KEY_AUTH_TOKEN, null)
    fun getSupabaseUrl(context: Context): String? = getPrefs(context).getString(KEY_SUPABASE_URL, null)
    fun getSupabaseAnonKey(context: Context): String? = getPrefs(context).getString(KEY_SUPABASE_ANON_KEY, null)
    fun isAuthenticated(context: Context): Boolean = !getUserId(context).isNullOrBlank()

    // --- Session State ---
    fun getStatus(context: Context): String = getPrefs(context).getString(KEY_SESSION_STATUS, "offline") ?: "offline"
    fun getSubject(context: Context): String = getPrefs(context).getString(KEY_SESSION_SUBJECT, "") ?: ""
    fun getSessionStartIso(context: Context): String? = getPrefs(context).getString(KEY_SESSION_START, null)
    fun getBreakStartIso(context: Context): String? = getPrefs(context).getString(KEY_BREAK_START, null)
    fun getAccumulatedBreakSec(context: Context): Long = getPrefs(context).getLong(KEY_ACCUMULATED_BREAK_SEC, 0L)
    fun getActivityId(context: Context): String? = getPrefs(context).getString(KEY_ACTIVITY_ID, null)

    fun isSessionRunning(context: Context): Boolean {
        val status = getStatus(context)
        return status == "studying" || status == "coding" || status == "reading"
    }

    fun isSessionPaused(context: Context): Boolean {
        val status = getStatus(context)
        return status == "paused" || status == "break"
    }

    fun isSessionActive(context: Context): Boolean {
        return isSessionRunning(context) || isSessionPaused(context)
    }

    fun saveSessionState(
        context: Context,
        status: String,
        subject: String,
        sessionStart: String?,
        breakStart: String?,
        accumulatedBreakSec: Long = 0L,
        activityId: String? = null
    ) {
        getPrefs(context).edit().apply {
            putString(KEY_SESSION_STATUS, status)
            putString(KEY_SESSION_SUBJECT, subject)
            putString(KEY_SESSION_START, sessionStart)
            putString(KEY_BREAK_START, breakStart)
            putLong(KEY_ACCUMULATED_BREAK_SEC, accumulatedBreakSec)
            putString(KEY_ACTIVITY_ID, activityId)
            apply()
        }
    }

    // --- Timestamp-Based Elapsed Time Calculation ---
    fun getElapsedFocusSeconds(context: Context): Long {
        val sessionStartIso = getSessionStartIso(context) ?: return 0L
        val startMs = parseIsoToMillis(sessionStartIso)
        if (startMs <= 0L) return 0L

        val accumulatedBreakMs = getAccumulatedBreakSec(context) * 1000L
        val nowMs = System.currentTimeMillis()

        return if (isSessionPaused(context)) {
            val breakStartIso = getBreakStartIso(context)
            val breakMs = parseIsoToMillis(breakStartIso)
            val effectiveBreakTime = if (breakMs > 0L) breakMs else nowMs
            val totalElapsed = effectiveBreakTime - startMs
            val net = totalElapsed - accumulatedBreakMs
            maxOf(0L, net / 1000L)
        } else {
            val totalElapsed = nowMs - startMs
            val net = totalElapsed - accumulatedBreakMs
            maxOf(0L, net / 1000L)
        }
    }

    fun formatDurationHms(totalSec: Long): String {
        val sec = maxOf(0L, totalSec)
        val h = sec / 3600
        val m = (sec % 3600) / 60
        val s = sec % 60
        return String.format(Locale.US, "%02d:%02d:%02d", h, m, s)
    }

    fun formatHumanDuration(totalSec: Long): String {
        if (totalSec <= 0L) return "0m"
        val h = totalSec / 3600
        val m = (totalSec % 3600) / 60
        return if (h > 0) {
            if (m > 0) "${h}h ${m}m" else "${h}h"
        } else {
            "${m}m"
        }
    }

    // --- Analytics Snapshot ---
    fun saveAnalytics(
        context: Context,
        todayFocusSeconds: Long,
        breakdownJson: String,
        streakDays: Int = 0
    ) {
        getPrefs(context).edit().apply {
            putLong(KEY_TODAY_FOCUS_SECONDS, todayFocusSeconds)
            putString(KEY_TODAY_BREAKDOWN_JSON, breakdownJson)
            putInt(KEY_STREAK_DAYS, streakDays)
            putLong(KEY_LAST_SYNC_TIMESTAMP, System.currentTimeMillis())
            apply()
        }
    }

    fun getTodayFocusSeconds(context: Context): Long = getPrefs(context).getLong(KEY_TODAY_FOCUS_SECONDS, 0L)
    fun getStreakDays(context: Context): Int = getPrefs(context).getInt(KEY_STREAK_DAYS, 0)

    fun getTodayBreakdown(context: Context): List<BreakdownItem> {
        val jsonStr = getPrefs(context).getString(KEY_TODAY_BREAKDOWN_JSON, null) ?: return emptyList()
        val items = mutableListOf<BreakdownItem>()
        try {
            val arr = JSONArray(jsonStr)
            for (i in 0 until arr.length()) {
                val obj = arr.getJSONObject(i)
                items.add(
                    BreakdownItem(
                        name = obj.optString("name", "Untagged"),
                        totalFocusSeconds = obj.optLong("totalFocusSeconds", 0L),
                        sessionCount = obj.optInt("sessionCount", 1),
                        percent = obj.optInt("percent", 0)
                    )
                )
            }
        } catch (e: Exception) {
            // Return fallback if malformed
        }
        return items
    }

    fun getSuggestedSubjects(context: Context): List<String> {
        val saved = getPrefs(context).getString(KEY_SUGGESTED_SUBJECTS, null)
        if (!saved.isNullOrBlank()) {
            return try {
                val arr = JSONArray(saved)
                val list = mutableListOf<String>()
                for (i in 0 until arr.length()) list.add(arr.getString(i))
                if (list.isNotEmpty()) list else getDefaultSubjects()
            } catch (e: Exception) {
                getDefaultSubjects()
            }
        }
        return getDefaultSubjects()
    }

    fun saveSuggestedSubjects(context: Context, subjects: List<String>) {
        val arr = JSONArray()
        subjects.forEach { arr.put(it) }
        getPrefs(context).edit().putString(KEY_SUGGESTED_SUBJECTS, arr.toString()).apply()
    }

    fun setSelectedSubject(context: Context, subjectName: String) {
        val clean = subjectName.trim().ifEmpty { "DSA" }
        getPrefs(context).edit().putString(KEY_SESSION_SUBJECT, clean).apply()
        refreshAllWidgets(context)
    }

    private fun getDefaultSubjects(): List<String> = listOf("DSA", "Math", "OS", "General")

    // --- Direct Widget Study Actions ---
    fun startSessionDirect(context: Context, subjectName: String) {
        val cleanSubject = subjectName.trim().ifEmpty { "Study Session" }
        saveSessionState(
            context = context,
            status = "studying",
            subject = cleanSubject,
            sessionStart = nowIso(),
            breakStart = null,
            accumulatedBreakSec = 0L
        )
        refreshAllWidgets(context)
        // Background sync to Supabase
        RoostWidgetHttpSync.syncSessionChange(context, "studying", cleanSubject, nowIso(), null)
    }

    fun pauseSessionDirect(context: Context) {
        if (!isSessionRunning(context)) return
        val breakTime = nowIso()
        val subject = getSubject(context)
        val start = getSessionStartIso(context)
        val accum = getAccumulatedBreakSec(context)

        saveSessionState(
            context = context,
            status = "paused",
            subject = subject,
            sessionStart = start,
            breakStart = breakTime,
            accumulatedBreakSec = accum
        )
        refreshAllWidgets(context)
        RoostWidgetHttpSync.syncSessionChange(context, "paused", subject, start, breakTime)
    }

    fun resumeSessionDirect(context: Context) {
        val breakStartIso = getBreakStartIso(context)
        var additionalBreakSec = 0L
        if (!breakStartIso.isNullOrBlank()) {
            val breakStartMs = parseIsoToMillis(breakStartIso)
            if (breakStartMs > 0L) {
                additionalBreakSec = maxOf(0L, (System.currentTimeMillis() - breakStartMs) / 1000L)
            }
        }

        val currentAccum = getAccumulatedBreakSec(context)
        val newAccum = currentAccum + additionalBreakSec
        val subject = getSubject(context)
        val start = getSessionStartIso(context)

        saveSessionState(
            context = context,
            status = "studying",
            subject = subject,
            sessionStart = start,
            breakStart = null,
            accumulatedBreakSec = newAccum
        )
        refreshAllWidgets(context)
        RoostWidgetHttpSync.syncSessionChange(context, "studying", subject, start, null)
    }

    fun stopSessionDirect(context: Context) {
        val finalFocusSec = getElapsedFocusSeconds(context)
        val subject = getSubject(context)
        val startIso = getSessionStartIso(context)
        val breakIso = getBreakStartIso(context)
        var totalBreakSec = getAccumulatedBreakSec(context)

        if (!breakIso.isNullOrBlank()) {
            val breakMs = parseIsoToMillis(breakIso)
            if (breakMs > 0L) {
                totalBreakSec += maxOf(0L, (System.currentTimeMillis() - breakMs) / 1000L)
            }
        }

        // Add to local today totals
        val oldToday = getTodayFocusSeconds(context)
        val newToday = oldToday + finalFocusSec

        // Update local breakdown list
        val breakdown = getTodayBreakdown(context).toMutableList()
        val existingIdx = breakdown.indexOfFirst { it.name.equals(subject, ignoreCase = true) }
        if (existingIdx >= 0) {
            val item = breakdown[existingIdx]
            breakdown[existingIdx] = item.copy(
                totalFocusSeconds = item.totalFocusSeconds + finalFocusSec,
                sessionCount = item.sessionCount + 1
            )
        } else if (subject.isNotBlank()) {
            breakdown.add(
                BreakdownItem(
                    name = subject,
                    totalFocusSeconds = finalFocusSec,
                    sessionCount = 1,
                    percent = 0
                )
            )
        }

        val totalSecSum = breakdown.sumOf { it.totalFocusSeconds }
        val updatedBreakdown = breakdown.map {
            it.copy(percent = if (totalSecSum > 0) ((it.totalFocusSeconds * 100) / totalSecSum).toInt() else 0)
        }.sortedByDescending { it.totalFocusSeconds }

        val jsonArr = JSONArray()
        for (item in updatedBreakdown) {
            val obj = JSONObject()
            obj.put("name", item.name)
            obj.put("totalFocusSeconds", item.totalFocusSeconds)
            obj.put("sessionCount", item.sessionCount)
            obj.put("percent", item.percent)
            jsonArr.put(obj)
        }

        saveAnalytics(context, newToday, jsonArr.toString(), getStreakDays(context))

        // Reset session state to online
        saveSessionState(
            context = context,
            status = "online",
            subject = "—",
            sessionStart = null,
            breakStart = null,
            accumulatedBreakSec = 0L
        )

        refreshAllWidgets(context)

        // Log session to Supabase
        if (!startIso.isNullOrBlank() && finalFocusSec > 0L) {
            RoostWidgetHttpSync.logCompletedSession(
                context = context,
                subject = subject,
                startedAt = startIso,
                endedAt = nowIso(),
                focusSeconds = finalFocusSec,
                breakSeconds = totalBreakSec
            )
        }
    }

    fun refreshAllWidgets(context: Context) {
        CoroutineScope(Dispatchers.Main).launch {
            try {
                RoostFocusWidget().updateAll(context)
                RoostBreakdownWidget().updateAll(context)
                RoostTodayWidget().updateAll(context)
            } catch (e: Exception) {
                // Ignore if widgets not placed
            }
        }
    }
}
