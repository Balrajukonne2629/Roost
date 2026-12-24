package com.roost.academic.widget

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.util.Log
import androidx.work.*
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

    fun tap(context: Context, intent: Intent) {
        val user = NativeSession.owner(context).current?.user ?: return restore(context)
        synchronized(RoostWidgetStore.lock) {
            val store = RoostWidgetStore(context, user)
            val row = store.active
            val team = store.state.optString("team")
            if (intent.dataString != store.target() || team.isBlank() || store.pending != null) return
            val start = intent.action == "START"
            val online = context.online()
            val action = TimerCommand.accept(start, online, row != null, false)
            when {
                intent.action == "SUBJECT" && row == null -> {
                    val choices = listOf("Focus", "DBMS", "OS")
                    val index = choices.indexOf(store.state.optString("subject", "Focus"))
                    store.state.put("subject", choices[(index + 1) % choices.size])
                    store.save("")
                }
                start && !online -> store.save("Offline - reconnect to start")
                action != null && intent.action in listOf("START", "STOP") -> {
                    val command = TimerCommand(action, user, row?.getString("team_id") ?: team,
                        row?.getString("session_id") ?: UUID.randomUUID().toString(),
                        row?.getString("subject") ?: store.state.optString("subject", "Focus"),
                        row?.getInt("seq") ?: 0, System.currentTimeMillis())
                    store.queue(command)
                    Log.i("StudyTimer", "Pending ${command.action} seq=${command.seq}")
                    schedule(context, command)
                }
            }
        }
        RoostWidgetUpdater.updateAll(context)
    }

    private fun schedule(context: Context, command: TimerCommand) {
        if (command.action == Action.OFFLINE_STOP) return
        val work = OneTimeWorkRequestBuilder<TimerWorker>()
            .setInputData(workDataOf("owner" to command.owner, "session" to command.session,
                "instant" to command.at, "action" to command.action.name))
        if (command.action != Action.START) work.setConstraints(
            Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build())
        WorkManager.getInstance(context).enqueueUniqueWork(
            "study-${command.action}-${command.session}-${command.at}", ExistingWorkPolicy.KEEP, work.build())
    }
}

class TimerWorker(context: Context, params: WorkerParameters) : Worker(context, params) {
    private val ctx = applicationContext
    private val lock = RoostWidgetStore.lock

    override fun doWork(): Result {
        val user = inputData.getString("owner") ?: return Result.failure()
        val owner = NativeSession.owner(ctx)
        val command = synchronized(lock) {
            val store = RoostWidgetStore(ctx, user)
            val pending = store.pending ?: return Result.success()
            if (pending.session != inputData.getString("session") ||
                pending.at != inputData.getLong("instant", 0) ||
                pending.action.name != inputData.getString("action") ||
                store.state.optBoolean("conflict")) return Result.success()
            pending
        }
        fun update(change: (RoostWidgetStore) -> Unit) = synchronized(lock) {
            val store = RoostWidgetStore(ctx, user)
            if (store.pending == command) change(store)
        }
        fun conflict() {
            update {
                it.state.put("conflict", true)
                it.save("Pending conflict - check app")
            }
            Log.w("StudyTimer", "Conflict ${command.action} seq=${command.seq}")
        }
        try {
            if (owner.current?.user != user) return Result.success()
            val token = owner.requireLogin(user, System.currentTimeMillis() / 1000).access
            val attempt = synchronized(lock) {
                val store = RoostWidgetStore(ctx, user)
                command.attempt(owner.current?.user, System.currentTimeMillis(), ctx.online(),
                    store.state.optBoolean("sent"))
            }
            if (attempt == Attempt.WAIT_FOR_LOGIN || attempt == Attempt.HOLD) return Result.success()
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
                    args.put("p_expected_seq", command.seq)
                    "stop_session"
                }
            }
            val result = try {
                LocalApi.request("/rest/v1/rpc/$rpc", if (reconcile) JSONObject() else args, token)
            } catch (e: ApiFailure) {
                if (e.status != 401) throw e
                owner.requireLogin(user, System.currentTimeMillis() / 1000, token)
                return Result.retry()
            }
            if (start) {
                val row = if (result.isBlank() || result.trim() == "null") null else JSONObject(result)
                if (row != null && row.getString("user_id") != user) return Result.failure()
                val matched = row?.optString("session_id") == command.session &&
                    row.optString("team_id") == command.team
                if (!matched && !reconcile) {
                    conflict()
                    return Result.success()
                }
                update { it.complete(row, if (matched) "" else "Start unconfirmed - check app") }
                Log.i("StudyTimer", if (matched) "Start confirmed" else "Start unconfirmed")
            } else {
                if (result.trim() != "\"${command.session}\"") {
                    conflict()
                    return Result.success()
                }
                update { it.complete(null) }
                Log.i("StudyTimer", "Stop confirmed seq=${command.seq}")
            }
            return Result.success()
        } catch (_: LoginRequired) {
            Log.i("StudyTimer", "Pending - sign in required")
            return Result.success()
        } catch (e: IOException) {
            if (e is ApiFailure && e.status in 400..499 && e.status !in listOf(408, 429) && e.code != "40001") {
                if (command.action == Action.START) {
                    update { it.complete(null, "Start rejected - check app") }
                } else conflict()
                return Result.success()
            }
            Log.i("StudyTimer", "Retry pending ${command.action}")
            return Result.retry()
        } catch (_: Exception) {
            conflict()
            return Result.failure()
        } finally {
            RoostWidgetUpdater.updateAll(ctx)
        }
    }
}

class RoostWidgetBootReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) = WidgetSync.restore(context)
}
