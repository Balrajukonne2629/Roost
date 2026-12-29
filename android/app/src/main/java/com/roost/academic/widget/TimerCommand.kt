package com.roost.academic.widget

internal enum class Action { START, BREAK, RESUME, STOP, OFFLINE_STOP, LOCAL_START, SAVE_LOCAL }
internal enum class Attempt { SEND, RECONCILE, WAIT_FOR_LOGIN }

internal data class TimerCommand(
    val action: Action, val owner: String, val team: String, val session: String,
    val subject: String, val seq: Int, val at: Long
) {
    val isStop get() = action == Action.STOP || action == Action.OFFLINE_STOP || action == Action.SAVE_LOCAL
    val offlineAt get() = if (action == Action.OFFLINE_STOP) java.time.Instant.ofEpochMilli(at).toString() else null

    val isTransition get() = action == Action.BREAK || action == Action.RESUME
    fun reconcileTransition(code: String) = isTransition && (code == "42501" || code == "22023")

    fun attempt(user: String?, now: Long, online: Boolean, sent: Boolean): Attempt = when {
        user != owner -> Attempt.WAIT_FOR_LOGIN
        action == Action.START && (sent || !online || now !in at..(at + 15000)) -> Attempt.RECONCILE
        else -> Attempt.SEND
    }

    companion object {
        // A stopped Chronometer still recomputes its old base on launcher reapply.
        fun fixedClock(running: Boolean, paused: Boolean, elapsedMs: Long): String? {
            if (running && !paused && elapsedMs < 21600000) return null
            val seconds = if (running) elapsedMs / 1000 else 0
            val hours = if (seconds >= 3600) "${seconds / 3600}:" else ""
            return hours + (seconds / 60 % 60).toString().padStart(2, '0') + ":" +
                (seconds % 60).toString().padStart(2, '0')
        }

        fun stopped(id: String?, lastStopped: String?, pending: TimerCommand?): Boolean =
            id != null && (id == lastStopped || (pending?.isStop == true && pending.session == id))

        fun transition(action: String?, state: String?): Action? = when {
            action == "BREAK" && state == "studying" -> Action.BREAK
            action == "RESUME" && state == "break" -> Action.RESUME
            else -> null
        }

        fun accept(start: Boolean, online: Boolean, running: Boolean, pending: Boolean): Action? = when {
            pending || start == running -> null
            start && !online -> Action.LOCAL_START
            start -> Action.START
            online -> Action.STOP
            else -> Action.OFFLINE_STOP
        }
    }
}
