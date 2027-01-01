package com.roost.academic.widget

import android.content.Context
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.os.SystemClock
import android.provider.Settings
import org.json.JSONObject

internal fun Context.online(): Boolean {
    val cm = getSystemService(ConnectivityManager::class.java) ?: return false
    val network = cm.getNetworkCapabilities(cm.activeNetwork) ?: return false
    return network.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET) &&
        network.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED)
}

internal class RoostWidgetStore(private val context: Context, val user: String) {
    private val boot get() = Settings.Global.getInt(context.contentResolver, Settings.Global.BOOT_COUNT, -1)
    private val prefs = context.getSharedPreferences("study_timer_v1", Context.MODE_PRIVATE)
    val state = JSONObject(prefs.getString(user, "{}")!!)
    val active get() = state.optJSONObject("active")
    val local get() = active?.has("localBreakMs") == true
    val pending get() = state.optJSONObject("pending")?.let {
        TimerCommand(Action.valueOf(it.getString("action")), user, it.getString("team"),
            it.getString("session"), it.getString("subject"), it.getInt("seq"), it.getLong("at"))
    }

    fun stopped(id: String?) = TimerCommand.stopped(id, state.optString("lastStopped"), pending)

    fun confirmStop(id: String) {
        state.put("lastStopped", id)
        complete(null)
    }

    fun queue(command: TimerCommand, elapsed: Long = SystemClock.elapsedRealtime()) {
        check(command.owner == user && pending == null)
        state.put("pending", JSONObject().put("action", command.action.name)
            .put("team", command.team).put("session", command.session)
            .put("subject", command.subject).put("seq", command.seq).put("at", command.at)
            .apply { if (command.timed) put("elapsed", elapsed).put("boot", boot) })
        state.remove("failure")
        state.remove("sent")
        state.remove("conflict")
        save(when (command.action) {
            Action.OFFLINE_STOP, Action.SAVE_LOCAL -> "Waiting to sync"
            Action.START -> "Contacting Roost"
            else -> "Pending"
        })
    }

    // Keep the job identity (raw at) stable. Persist one corrected instant before
    // the first RPC so retries, including simultaneous workers, send identical data.
    val correctedAt get() = state.optJSONObject("pending")?.let {
        if (it.has("serverAt")) it.getLong("serverAt") else null
    }

    fun calibrate(command: TimerCommand, sent: Long, received: Long, serverMs: Long): Long {
        correctedAt?.let { return it }
        val record = state.getJSONObject("pending")
        val instant = command.serverTap(record.optLong("elapsed", -1), record.optInt("boot", -1),
            boot, sent, received, serverMs)
        record.put("serverAt", instant)
        save(state.optString("message"))
        return instant
    }

    fun complete(row: JSONObject?, message: String = "") {
        state.put("active", row)
        state.remove("pending")
        state.remove("sent")
        state.remove("conflict")
        state.put("confirmedAt", System.currentTimeMillis())
        save(message)
    }

    fun save(message: String) {
        state.put("message", message)
        check(prefs.edit().putString(user, state.toString()).commit())
    }

    companion object {
        val lock = Any()
        fun legacy(context: Context, user: String): Boolean {
            val old = context.getSharedPreferences("roost_widget_store", Context.MODE_PRIVATE)
            return old.getString("owner_user_id", "") == user &&
                (old.getBoolean("started_by_widget", false) || old.getString("pending_stops_json", "[]") != "[]")
        }
    }
}
