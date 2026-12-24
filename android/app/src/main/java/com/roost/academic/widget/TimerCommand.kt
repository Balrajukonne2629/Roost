package com.roost.academic.widget

internal enum class Action { START, STOP, OFFLINE_STOP }
internal enum class Attempt { SEND, RECONCILE, HOLD, WAIT_FOR_LOGIN }

internal data class TimerCommand(
    val action: Action, val owner: String, val team: String, val session: String,
    val subject: String, val seq: Int, val at: Long
) {
    fun attempt(user: String?, now: Long, online: Boolean, sent: Boolean): Attempt = when {
        user != owner -> Attempt.WAIT_FOR_LOGIN
        // No approved server contract for both the sequence and original instant yet.
        action == Action.OFFLINE_STOP -> Attempt.HOLD
        action == Action.START && (sent || !online || now !in at..(at + 15000)) -> Attempt.RECONCILE
        else -> Attempt.SEND
    }

    companion object {
        fun accept(start: Boolean, online: Boolean, running: Boolean, pending: Boolean): Action? = when {
            pending || start == running -> null
            start && !online -> null
            start -> Action.START
            online -> Action.STOP
            else -> Action.OFFLINE_STOP
        }
    }
}
