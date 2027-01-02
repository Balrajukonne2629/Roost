package com.roost.academic.widget

import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import org.json.JSONObject

@CapacitorPlugin(name = "RoostWidget")
class RoostWidgetPlugin : Plugin() {
    override fun handleOnResume() {
        super.handleOnResume()
        DailyWidgets.refresh(context)
    }

    @PluginMethod fun refreshDaily(call: PluginCall) {
        DailyWidgets.refresh(context)
        call.resolve()
    }

    @PluginMethod fun timerStatus(call: PluginCall) {
        val user = call.getString("userId") ?: return call.reject("Missing user")
        synchronized(RoostWidgetStore.lock) {
            if (NativeSession.owner(context).current?.user != user) return call.reject("Wrong account")
            val store = RoostWidgetStore(context, user)
            val pending = store.pending
            val result = JSObject().put("online", context.online())
                .put("pending", pending?.action?.name ?: "")
                .put("local", store.local).put("teamId", store.state.optString("team"))
                .put("conflict", store.state.optBoolean("conflict"))
            store.active?.takeIf { it.optString("user_id") == user && pending?.isStop != true }
                ?.let { result.put("active", it) }
            call.resolve(result)
        }
    }

    @PluginMethod fun localTimer(call: PluginCall) {
        val user = call.getString("userId") ?: return call.reject("Missing user")
        val id = call.getString("sessionId") ?: return call.reject("Missing session")
        val team = call.getString("teamId") ?: return call.reject("Missing team")
        val action = when (call.getString("action")) {
            "start" -> Action.LOCAL_START
            "stop" -> Action.STOP
            "break" -> Action.BREAK
            "resume" -> Action.RESUME
            else -> return call.reject("Invalid action")
        }
        synchronized(RoostWidgetStore.lock) {
            if (NativeSession.owner(context).current?.user != user) return call.reject("Wrong account")
            val store = RoostWidgetStore(context, user)
            val subject = store.active?.optString("subject") ?: call.getString("subject").orEmpty()
            if (action == Action.STOP && store.stopped(id)) return call.resolve()
            try {
                store.changeLocal(TimerCommand(action, user, team, id, subject,
                    call.getInt("seq") ?: 0, System.currentTimeMillis()))
            } catch (_: IllegalArgumentException) {
                return call.reject("Timer changed or invalid subject. Check the timer and retry.")
            }
        }
        WidgetSync.restore(context)
        call.resolve()
    }

    // A confirmed app Stop must survive WebView teardown and late query results.
    @PluginMethod fun stop(call: PluginCall) {
        val user = call.getString("userId") ?: return call.reject("Missing user")
        val id = call.getString("sessionId") ?: return call.reject("Missing session")
        synchronized(RoostWidgetStore.lock) {
            if (NativeSession.owner(context).current?.user != user) return call.reject("Wrong account")
            val store = RoostWidgetStore(context, user)
            val row = store.active
            if (store.local) return call.reject("Local timer changed. Refresh and retry.")
            if (call.getBoolean("offline") == true) {
                if (store.stopped(id)) return call.resolve()
                if (row == null || row.getString("session_id") != id ||
                    row.getString("team_id") != call.getString("teamId") ||
                    row.getInt("seq") != call.getInt("seq") || store.pending != null)
                    return call.reject("Timer changed. Reconnect and refresh.")
                store.queue(TimerCommand(Action.OFFLINE_STOP, user, row.getString("team_id"),
                    id, row.getString("subject"), row.getInt("seq"), System.currentTimeMillis()))
            } else if ((row == null || row.optString("session_id") == id) &&
                (store.pending == null || store.pending?.session == id)) {
                store.confirmStop(id)
            }
        }
        WidgetSync.restore(context)
        call.resolve()
    }

    // A failed offline refetch must not republish cached WebView data.
    @PluginMethod fun checkStop(call: PluginCall) {
        val user = NativeSession.owner(context).current?.user ?: return call.resolve()
        if (user != call.getString("userId")) return call.resolve()
        val stopped = synchronized(RoostWidgetStore.lock) {
            RoostWidgetStore(context, user).stopped(call.getString("sessionId"))
        }
        if (stopped) RoostWidgetUpdater.updateAll(context)
        call.resolve(JSObject().put("stopped", stopped))
    }

    @PluginMethod fun syncState(call: PluginCall) {
        val user = call.getString("userId") ?: return call.reject("Missing user")
        val team = call.getString("teamId") ?: return call.reject("Missing team")
        if (NativeSession.owner(context).current?.user != user) return call.reject("Wrong account")
        synchronized(RoostWidgetStore.lock) {
            val store = RoostWidgetStore(context, user)
            val row = call.getObject("active")?.let { JSONObject(it.toString()) }
            if (row != null && row.getString("user_id") != user) return call.reject("Wrong timer owner")
            if (store.stopped(row?.optString("session_id"))) {
                return call.resolve(JSObject().put("stopped", true))
            }
            if (store.local) return call.resolve()
            store.state.put("team", team)
            val observedAt = call.getLong("observedAt") ?: return call.reject("Missing observation time")
            val pending = store.pending
            if (row == null && pending?.isTransition == true && observedAt >= pending.at) {
                store.confirmStop(pending.session)
            } else if (pending == null && observedAt >= store.state.optLong("confirmedAt")) {
                if (row?.optString("session_id") != store.active?.optString("session_id") ||
                    row?.optInt("seq") != store.active?.optInt("seq")) store.state.remove("failure")
                // A web stop must also invalidate late snapshots of this widget session.
                if (row == null) store.active?.let { store.state.put("lastStopped", it.getString("session_id")) }
                store.state.put("active", row).put("confirmedAt", observedAt)
                store.save("")
            } else store.save(store.state.optString("message"))
        }
        WidgetSync.restore(context)
        call.resolve()
    }
}
