package com.roost.academic.widget

import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import org.json.JSONObject

@CapacitorPlugin(name = "RoostWidget")
class RoostWidgetPlugin : Plugin() {
    @PluginMethod fun syncState(call: PluginCall) {
        val user = call.getString("userId") ?: return call.reject("Missing user")
        val team = call.getString("teamId") ?: return call.reject("Missing team")
        if (NativeSession.owner(context).current?.user != user) return call.reject("Wrong account")
        synchronized(RoostWidgetStore.lock) {
            val store = RoostWidgetStore(context, user)
            val row = call.getObject("active")?.let { JSONObject(it.toString()) }
            if (row != null && row.getString("user_id") != user) return call.reject("Wrong timer owner")
            store.state.put("team", team)
            if (store.pending == null &&
                (call.getLong("observedAt") ?: 0L) >= store.state.optLong("confirmedAt")) {
                store.state.put("active", row)
                store.save("")
            } else store.save(store.state.optString("message"))
        }
        WidgetSync.restore(context)
        call.resolve()
    }
}
