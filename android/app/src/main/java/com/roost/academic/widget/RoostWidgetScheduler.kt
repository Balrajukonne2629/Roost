package com.roost.academic.widget

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.util.Log
import android.os.PersistableBundle
import android.os.SystemClock
import org.json.JSONObject
import java.io.IOException
import java.util.UUID

internal object WidgetSync {
    fun restore(context: Context) {
        val user = NativeSession.owner(context).current?.user
        if (user != null) synchronized(RoostWidgetStore.lock) {
            val store = RoostWidgetStore(context, user)
            if (!store.state.optBoolean("conflict")) store.pending?.let { schedule(context, it) }
        }
        RoostWidgetUpdater.updateAll(context)
    }

    fun tap(context: Context, intent: Intent, receiver: BroadcastReceiver) {
        val tapped = SystemClock.elapsedRealtime()
        val wallAtTap = System.currentTimeMillis()
        val user = NativeSession.owner(context).current?.user ?: return restore(context)
        synchronized(RoostWidgetStore.lock) {
            val store = RoostWidgetStore(context, user)
            val row = store.active
            val team = store.state.optString("team")
            if (intent.dataString != store.target() || team.isBlank() || store.pending != null) return
            val start = intent.action == "START"
            val online = context.online()
            val transition = TimerCommand.transition(intent.action, row?.optString("state"))
            val action = when (intent.action) {
                "START", "STOP" -> TimerCommand.accept(start, online, row != null, false)
                else -> transition
            }
            when {
                intent.action == "SUBJECT" && row == null -> {
                    val choices = listOf("Focus", "DBMS", "OS")
                    val index = choices.indexOf(store.state.optString("subject", "Focus"))
                    store.state.put("subject", choices[(index + 1) % choices.size])
                    store.save("")
                }
                transition != null && !online && !store.local -> store.save("Reconnect to change the timer")
                action != null -> {
                    val command = TimerCommand(action, user, row?.getString("team_id") ?: team,
                        row?.getString("session_id") ?: UUID.randomUUID().toString(),
                        row?.getString("subject") ?: store.state.optString("subject", "Focus"),
                        row?.getInt("seq") ?: 0,
                        if (start || store.local) System.currentTimeMillis() else wallAtTap)
                    if (action == Action.LOCAL_START || store.local) store.changeLocal(command)
                    else store.queue(command, tapped)
                    store.pending?.let { WidgetJobService.enqueue(context, user, it, receiver) }
                }
            }
        }
        RoostWidgetUpdater.updateAll(context)
    }

    private fun schedule(context: Context, command: TimerCommand) {
        WidgetJobService.enqueue(context, command.owner, command)
    }
}

internal class TimerWorker(private val ctx: Context, private val inputData: PersistableBundle) {
    private val lock = RoostWidgetStore.lock

    fun doWork(): JobOutcome {
        val user = inputData.getString("owner") ?: return JobOutcome.DONE
        val owner = NativeSession.owner(ctx)
        val command = synchronized(lock) {
            val store = RoostWidgetStore(ctx, user)
            val pending = store.pending ?: return JobOutcome.DONE
            if (pending.session != inputData.getString("session") ||
                pending.at != inputData.getLong("instant", 0) ||
                pending.action.name != inputData.getString("action") ||
                store.state.optBoolean("conflict")) return JobOutcome.DONE
            pending
        }
        fun update(change: (RoostWidgetStore) -> Unit) = synchronized(lock) {
            val store = RoostWidgetStore(ctx, user)
            if (store.pending == command) change(store)
        }
        fun reject() {
            val label = if (command.isStop) "Stop" else if (command.action == Action.BREAK) "Break" else "Resume"
            val refreshed = runCatching {
                val token = owner.requireLogin(user, System.currentTimeMillis() / 1000).access
                val result = LocalApi.request("/rest/v1/rpc/get_active_session", JSONObject(), token)
                if (result.trim() == "null") null else JSONObject(result).takeUnless { it.isNull("session_id") }
                    ?.also { require(it.getString("user_id") == user) }
            }
            update { store ->
                val row = refreshed.getOrElse { store.active }
                val applied = command.isTransition && row?.optString("session_id") == command.session &&
                    row.optInt("seq") == command.seq + 1 && store.correctedAt != null &&
                    row.optString("state") == (if (command.action == Action.BREAK) "break" else "studying") &&
                    runCatching { java.time.Instant.parse(row.getString("state_since")).toEpochMilli() }
                        .getOrNull() == store.correctedAt
                if (!applied) store.state.put("failure", if (refreshed.isSuccess) "$label failed" else "$label failed · refresh")
                if (refreshed.isSuccess && row == null) store.confirmStop(command.session)
                else store.complete(row)
            }
        }
        fun conflict() {
            if (command.timed) return reject()
            update {
                it.state.put("conflict", true)
                it.save("Pending conflict - check app")
            }
            Log.w("StudyTimer", "Conflict ${command.action} seq=${command.seq}")
        }
        try {
            if (owner.current?.user != user) return JobOutcome.DONE
            var token = owner.requireLogin(user, System.currentTimeMillis() / 1000).access
            fun request(rpc: String, args: JSONObject): String {
                val path = "/rest/v1/rpc/$rpc"
                return try {
                    LocalApi.request(path, args, token)
                } catch (e: ApiFailure) {
                    if (e.status != 401) throw e
                    token = owner.requireLogin(user, System.currentTimeMillis() / 1000, token).access
                    LocalApi.request(path, args, token)
                }
            }
            val attempt = synchronized(lock) {
                val store = RoostWidgetStore(ctx, user)
                command.attempt(owner.current?.user, System.currentTimeMillis(), ctx.online(),
                    store.state.optBoolean("sent"))
            }
            if (attempt == Attempt.WAIT_FOR_LOGIN) return JobOutcome.DONE
            if (command.action == Action.SAVE_LOCAL) {
                val row = synchronized(lock) {
                    val store = RoostWidgetStore(ctx, user)
                    if (store.pending != command || !store.local) return JobOutcome.DONE
                    requireNotNull(store.active)
                }
                try {
                    saveLocalHistory(command, row, token)
                } catch (e: ApiFailure) {
                    if (e.status != 401) throw e
                    owner.requireLogin(user, System.currentTimeMillis() / 1000, token)
                    return JobOutcome.RETRY
                }
                update { it.confirmStop(command.session) }
                DailyWidgets.refresh(ctx)
                return JobOutcome.DONE
            }
            val start = command.action == Action.START
            val reconcile = attempt == Attempt.RECONCILE
            val args = JSONObject().put("p_session_id", command.session)
            val rpc = when {
                reconcile -> "get_active_session"
                start -> {
                    args.put("p_team_id", command.team).put("p_subject", command.subject)
                    update { it.state.put("sent", true); it.save("Start pending") }
                    "start_session"
                }
                else -> {
                    val saved = synchronized(lock) {
                        val store = RoostWidgetStore(ctx, user)
                        if (store.pending != command) return JobOutcome.DONE
                        store.correctedAt
                    }
                    val instant = saved ?: run {
                        val sample = ClockSample.measure {
                            val sent = SystemClock.elapsedRealtime()
                            val now = request("widget_clock_ms", JSONObject()).trim().toLong()
                            ClockSample(sent, SystemClock.elapsedRealtime(), now)
                        }
                        synchronized(lock) {
                            val store = RoostWidgetStore(ctx, user)
                            if (store.pending != command) return JobOutcome.DONE
                            store.calibrate(command, sample.sent, sample.received, sample.serverMs)
                        }
                    }
                    args.put("p_expected_seq", command.seq)
                        .put("p_offline_at", command.copy(at = instant).offlineAt)
                    when (command.action) {
                        Action.BREAK -> "take_break"
                        Action.RESUME -> "resume_session"
                        else -> "stop_session"
                    }
                }
            }
            val result = try {
                if (command.timed) request(rpc, args)
                else LocalApi.request("/rest/v1/rpc/$rpc", if (reconcile) JSONObject() else args, token)
            } catch (e: ApiFailure) {
                when {
                    reconcile && e.code == "PGRST202" ->
                        LocalApi.request("/rest/v1/rpc/heartbeat_session", args, token)
                    !command.timed && e.status == 401 -> {
                        owner.requireLogin(user, System.currentTimeMillis() / 1000, token)
                        return JobOutcome.RETRY
                    }
                    else -> throw e
                }
            }
            if (start || command.action == Action.BREAK || command.action == Action.RESUME) {
                val row = if (result.isBlank() || result.trim() == "null") null
                    else JSONObject(result).takeUnless { it.isNull("session_id") }
                if (row != null && row.getString("user_id") != user) { conflict(); return JobOutcome.DONE }
                val matched = row?.optString("session_id") == command.session &&
                    row.optString("team_id") == command.team
                if (!start) {
                    val expected = if (command.action == Action.BREAK) "break" else "studying"
                    if (row != null && (!matched || row.getInt("seq") != command.seq + 1 ||
                        row.getString("state") != expected)) {
                        conflict()
                    } else {
                        update { it.complete(row) }
                        if (row == null) DailyWidgets.refresh(ctx)
                    }
                    return JobOutcome.DONE
                }
                if (!matched && !reconcile) {
                    conflict()
                    return JobOutcome.DONE
                }
                update { it.complete(row, if (matched) "" else "Start unconfirmed - check app") }
                Log.i("StudyTimer", if (matched) "Start confirmed" else "Start unconfirmed")
            } else {
                if (result.trim() != "\"${command.session}\"") {
                    conflict()
                    return JobOutcome.DONE
                }
                update { it.confirmStop(command.session) }
                DailyWidgets.refresh(ctx)
                Log.i("StudyTimer", "Stop confirmed seq=${command.seq}")
            }
            return JobOutcome.DONE
        } catch (_: LoginRequired) {
            if (command.timed) {
                reject()
                return JobOutcome.DONE
            }
            Log.i("StudyTimer", "Pending - sign in required")
            return JobOutcome.DONE
        } catch (e: IOException) {
            if (e is ApiFailure && command.rejected(e.status, e.code)) {
                reject()
                return JobOutcome.DONE
            }
            if (e is ApiFailure && e.status in 400..499 && e.status !in listOf(408, 429) && e.code != "40001") {
                if (command.action == Action.START) {
                    update { it.complete(null, "Start rejected - check app") }
                } else conflict()
                return JobOutcome.DONE
            }
            Log.i("StudyTimer", "Retry pending ${command.action}")
            return JobOutcome.RETRY
        } catch (_: Exception) {
            conflict()
            return JobOutcome.DONE
        } finally {
            RoostWidgetUpdater.updateAll(ctx)
        }
    }
}

class RoostWidgetBootReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        WidgetSync.restore(context)
        DailyWidgets.refresh(context)
    }
}
