package com.roost.academic.widget

import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import com.roost.academic.BuildConfig
import org.json.JSONObject
import java.util.concurrent.Executors

@CapacitorPlugin(name = "NativeAuth")
class NativeAuthPlugin : Plugin() {
    private val executor = Executors.newSingleThreadExecutor()

    @PluginMethod fun invoke(call: PluginCall) {
        executor.execute {
            try {
                check(BuildConfig.DEBUG && call.getString("url") == LocalApi.url &&
                    BuildConfig.SPIKE_KEY.isNotBlank() && call.getString("key") == BuildConfig.SPIKE_KEY)
                val owner = NativeSession.owner(context)
                val result = execute(owner, call)
                val response = JSObject()
                if (result != null) {
                    response.put("access_token", result.access)
                    response.put("expires_at", result.expires)
                    response.put("user", JSONObject(result.profile))
                }
                call.resolve(response)
            } catch (_: LoginRequired) {
                WidgetSync.restore(context)
                call.reject("Sign in required", "EXPIRED")
            } catch (e: ApiFailure) {
                call.reject("Authentication failed (HTTP ${e.status})", "AUTH")
            } catch (_: Exception) {
                call.reject("Check the local test server and Android configuration", "UNAVAILABLE")
            }
        }
    }

    private fun execute(owner: SessionOwner, call: PluginCall): Login? {
        val op = call.getString("op")
        val body = JSONObject((call.getObject("body") ?: JSObject()).toString())
        val remember = call.getBoolean("remember", false) == true
        fun login() = owner.requireLogin(owner.current?.user ?: throw LoginRequired(),
            System.currentTimeMillis() / 1000)
        fun auth(path: String) = LocalApi.request("/auth/v1/$path", body)
        when (op) {
            "handoff" -> owner.handoff(body.login(remember))
            "session" -> return if (owner.current == null) null else login()
            "logout" -> {
                val old = owner.current
                owner.replace(null)
                WidgetSync.restore(context)
                if (old != null) LocalApi.request("/auth/v1/logout?scope=local", JSONObject(), old.access)
                return null
            }
            "others" -> LocalApi.request("/auth/v1/logout?scope=others", JSONObject(), login().access)
            "update" -> {
                val old = login()
                val profile = JSONObject(LocalApi.request("/auth/v1/user", body, old.access, "PUT"))
                synchronized(owner) {
                    val current = owner.current ?: throw LoginRequired()
                    check(current.user == profile.getString("id"))
                    owner.replace(current.copy(profile = profile.toString()))
                }
            }
            "resend", "recover" -> {
                auth(op)
                return null
            }
            "password", "signup", "verify" -> {
                val response = JSONObject(auth(if (op == "password") "token?grant_type=password" else op))
                if (op == "signup" && !response.has("access_token")) return null
                owner.replace(response.login(remember))
            }
            else -> error("Unknown authentication operation")
        }
        WidgetSync.restore(context)
        return if (op == "handoff") null else owner.current
    }

    override fun handleOnDestroy() {
        executor.shutdown()
        super.handleOnDestroy()
    }
}
