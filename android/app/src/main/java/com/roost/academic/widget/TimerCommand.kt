package com.roost.academic.widget

internal enum class Action { START, BREAK, RESUME, STOP, OFFLINE_STOP, LOCAL_START, SAVE_LOCAL }
internal enum class Attempt { SEND, RECONCILE, WAIT_FOR_LOGIN }

internal data class ClockSample(val sent: Long, val received: Long, val serverMs: Long) {
    val roundTrip get() = received - sent

    companion object {
        fun measure(read: () -> ClockSample): ClockSample {
            val first = read()
            // A cold TLS connection skews the midpoint toward request setup.
            if (first.roundTrip <= 250) return first
            return minOf(first, read(), compareBy { it.roundTrip })
        }
    }
}

internal data class TimerCommand(
    val action: Action, val owner: String, val team: String, val session: String,
    val subject: String, val seq: Int, val at: Long
) {
    val isStop get() = action == Action.STOP || action == Action.OFFLINE_STOP || action == Action.SAVE_LOCAL
    val timed get() = isTransition || action == Action.STOP || action == Action.OFFLINE_STOP
    val offlineAt get() = if (timed) java.time.Instant.ofEpochMilli(at).toString() else null

    val isTransition get() = action == Action.BREAK || action == Action.RESUME
    fun rejected(status: Int, code: String) = timed && code != "40001" &&
        (status in 400..499 && status !in listOf(408, 429) || code == "P0001")

    // Translate the original wall time via the offset at the tap. elapsedRealtime
    // includes suspend and survives process death, but cannot span a reboot.
    fun serverTap(tapElapsed: Long, tapBoot: Int, boot: Int, sent: Long, received: Long,
                  serverMs: Long): Long {
        require(tapBoot >= 0 && boot >= 0)
        if (tapBoot != boot) {
            // A Stop may have been queued without a clock sample. Send the
            // original wall time unchanged so stop_session can validate it.
            require(action == Action.STOP || action == Action.OFFLINE_STOP)
            return at
        }
        require(tapElapsed in 0..sent && received >= sent)
        val age = (sent - tapElapsed) + (received - sent) / 2
        return serverMs - age
    }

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
