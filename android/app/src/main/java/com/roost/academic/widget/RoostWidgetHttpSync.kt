package com.roost.academic.widget

import android.content.Context
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import org.json.JSONObject
import java.io.OutputStreamWriter
import java.net.HttpURLConnection
import java.net.URL

object RoostWidgetHttpSync {

    fun syncSessionChange(
        context: Context,
        status: String,
        subject: String,
        sessionStart: String?,
        breakStart: String?
    ) {
        val userId = RoostWidgetStore.getUserId(context) ?: return
        val token = RoostWidgetStore.getAuthToken(context)
        val supabaseUrl = RoostWidgetStore.getSupabaseUrl(context) ?: return
        val anonKey = RoostWidgetStore.getSupabaseAnonKey(context) ?: return

        CoroutineScope(Dispatchers.IO).launch {
            try {
                val endpoint = "$supabaseUrl/rest/v1/live_sessions?user_id=eq.$userId"
                val url = URL(endpoint)
                val conn = url.openConnection() as HttpURLConnection
                conn.requestMethod = "PATCH"
                conn.setRequestProperty("apikey", anonKey)
                conn.setRequestProperty("Authorization", "Bearer ${token ?: anonKey}")
                conn.setRequestProperty("Content-Type", "application/json")
                conn.setRequestProperty("Prefer", "return=minimal")
                conn.doOutput = true
                conn.connectTimeout = 5000
                conn.readTimeout = 5000

                val body = JSONObject().apply {
                    put("status", status)
                    put("subject", subject)
                    put("session_start", sessionStart ?: JSONObject.NULL)
                    put("break_start", breakStart ?: JSONObject.NULL)
                    put("updated_at", RoostWidgetStore.nowIso())
                }

                OutputStreamWriter(conn.outputStream).use { writer ->
                    writer.write(body.toString())
                    writer.flush()
                }

                val responseCode = conn.responseCode
                conn.disconnect()
            } catch (e: Exception) {
                // Ignore failure in offline mode; local state is preserved
            }
        }
    }

    fun logCompletedSession(
        context: Context,
        subject: String,
        startedAt: String,
        endedAt: String,
        focusSeconds: Long,
        breakSeconds: Long
    ) {
        val userId = RoostWidgetStore.getUserId(context) ?: return
        val token = RoostWidgetStore.getAuthToken(context)
        val supabaseUrl = RoostWidgetStore.getSupabaseUrl(context) ?: return
        val anonKey = RoostWidgetStore.getSupabaseAnonKey(context) ?: return

        CoroutineScope(Dispatchers.IO).launch {
            try {
                // 1. Insert into study_sessions
                val endpoint = "$supabaseUrl/rest/v1/study_sessions"
                val url = URL(endpoint)
                val conn = url.openConnection() as HttpURLConnection
                conn.requestMethod = "POST"
                conn.setRequestProperty("apikey", anonKey)
                conn.setRequestProperty("Authorization", "Bearer ${token ?: anonKey}")
                conn.setRequestProperty("Content-Type", "application/json")
                conn.setRequestProperty("Prefer", "return=minimal")
                conn.doOutput = true
                conn.connectTimeout = 6000
                conn.readTimeout = 6000

                val body = JSONObject().apply {
                    put("user_id", userId)
                    put("subject", subject)
                    put("started_at", startedAt)
                    put("ended_at", endedAt)
                    put("focus_seconds", focusSeconds)
                    put("break_seconds", breakSeconds)
                    put("session_outcome", "completed")
                }

                OutputStreamWriter(conn.outputStream).use { writer ->
                    writer.write(body.toString())
                    writer.flush()
                }

                conn.responseCode
                conn.disconnect()

                // 2. Update live_sessions to online
                syncSessionChange(context, "online", "—", null, null)
            } catch (e: Exception) {
                // Offline fallback
            }
        }
    }
}
