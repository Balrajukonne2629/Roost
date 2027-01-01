package com.roost.academic.widget

import java.io.IOException
import java.util.concurrent.Executors
import java.util.concurrent.Callable
import org.junit.Assert.*
import org.junit.Test

class StudyTimerTest {
    private val a = Login("alice", "access", "rotate", 100, "{}", true)
    private val b = a.copy(user = "bob", refresh = "bob-only")
    private val stop = TimerCommand(Action.STOP, "alice", "A", "session", "Math", 4, 100)

    @Test fun subjectRedrawAndPendingStartNeverAdvanceAnIdleClock() {
        for (age in listOf(0L, 1000L, 8000L, 60000L)) {
            assertEquals("00:00", TimerCommand.fixedClock(false, false, age))
        }
        assertNull(TimerCommand.fixedClock(true, false, 0L))
        assertNull(TimerCommand.fixedClock(true, false, 8000L))
        assertEquals("00:08", TimerCommand.fixedClock(true, true, 8999L))
        assertEquals("1:05:03", TimerCommand.fixedClock(true, true, 3903000L))
        assertEquals("6:00:00", TimerCommand.fixedClock(true, false, 21600000L))
    }

    @Test fun permanentRejectionsReadBackWithoutBecomingStarts() {
        for (action in Action.entries) {
            val command = stop.copy(action = action)
            for (code in listOf("42501", "22023"))
                assertEquals(action in listOf(Action.STOP, Action.OFFLINE_STOP, Action.BREAK, Action.RESUME),
                    command.rejected(400, code))
            assertFalse(command.rejected(409, "40001"))
            assertFalse(command.rejected(429, ""))
            assertFalse(command.rejected(503, ""))
            assertEquals(command.timed, command.rejected(401, ""))
        }
        assertNull(TimerCommand.accept(true, true, true, false))
    }

    @Test fun delayedTapUsesServerTimeAcrossBothClockErrors() {
        for (skew in listOf(-120000L, 120000L)) {
            val command = stop.copy(at = 1000000L + skew)
            val corrected = command.serverTap(5000, 7, 7, 305000, 305200, 1300100)
            assertEquals(-skew, corrected - command.at)
            assertEquals(1000000L, corrected)
            assertEquals(1000000L, command.serverTap(5000, 7, 7, 605000, 605200, 1600100))
        }
    }

    @Test fun rebootBeforeReconnectUsesPersistedWallTimeOnlyForServerStops() {
        for (action in listOf(Action.OFFLINE_STOP, Action.STOP)) {
            val pending = stop.copy(action = action, at = 1700000000123L)
            // New uptime may be shorter or longer than the previous boot's uptime.
            for (sent in listOf(500L, 605000L)) {
                assertEquals(pending.at, pending.serverTap(5000, 7, 8, sent, sent + 100, pending.at + 900000))
            }
        }
        for (action in listOf(Action.BREAK, Action.RESUME, Action.SAVE_LOCAL, Action.START)) {
            assertTrue(runCatching { stop.copy(action = action).serverTap(5000, 7, 8, 6000, 6100, 10000) }.isFailure)
        }
        assertTrue(runCatching { stop.serverTap(5000, -1, -1, 6000, 6100, 10000) }.isFailure)
    }

    @Test fun preferWarmClockSampleAndAvoidRedundantFastReads() {
        val cold = ClockSample(100, 1600, 1001500)
        val warm = ClockSample(1600, 1800, 1001700)
        val samples = listOf(cold, warm).iterator()
        assertEquals(warm, ClockSample.measure { samples.next() })
        val fast = listOf(warm).iterator()
        assertEquals(warm, ClockSample.measure { fast.next() })
    }

    @Test fun transitionsRequireMatchingServerState() {
        assertEquals(Action.BREAK, TimerCommand.transition("BREAK", "studying"))
        assertEquals(Action.RESUME, TimerCommand.transition("RESUME", "break"))
        assertNull(TimerCommand.transition("BREAK", "break"))
        assertNull(TimerCommand.transition("RESUME", "studying"))
        assertNull(TimerCommand.transition("BREAK", null))
    }

    @Test fun signInErrorsAreSpecificAndDoNotEchoArbitraryServerText() {
        assertTrue(authErrorMessage(400, "invalid_credentials").contains("password"))
        assertTrue(authErrorMessage(400, "email_not_confirmed").contains("Verify"))
        assertFalse(authErrorMessage(400, "untrusted").contains("untrusted"))
    }

    @Test fun doubleTapsAndOfflineStart() {
        assertEquals(Action.START, TimerCommand.accept(true, true, false, false))
        assertNull(TimerCommand.accept(true, true, false, true))
        assertNull(TimerCommand.accept(true, true, true, false))
        assertEquals(Action.LOCAL_START, TimerCommand.accept(true, false, false, false))
        assertNull(TimerCommand.accept(false, true, true, true))
        assertNull(TimerCommand.accept(false, true, false, false))
    }

    @Test fun retryAndAccountIsolation() {
        assertEquals(Attempt.SEND, stop.attempt("alice", 101, true, false))
        assertEquals(Attempt.SEND, stop.attempt("alice", 200, true, true))
        assertEquals(Attempt.WAIT_FOR_LOGIN, stop.attempt("bob", 300, true, true))
        assertEquals(Attempt.WAIT_FOR_LOGIN, stop.attempt(null, 400, true, true))
        val offline = stop.copy(action = TimerCommand.accept(false, false, true, false)!!)
        assertEquals(Attempt.SEND, offline.attempt("alice", 500, true, false))
        assertEquals("1970-01-01T00:00:00.100Z", offline.offlineAt)
        assertEquals(offline.offlineAt, stop.offlineAt)
        assertEquals(Attempt.WAIT_FOR_LOGIN, offline.attempt("bob", 500, true, false))
        assertEquals(4, offline.seq)
        assertEquals(100L, offline.at)
    }

    @Test fun serverActionsCarryTheOriginalInstant() {
        for (action in listOf(Action.BREAK, Action.RESUME, Action.STOP, Action.OFFLINE_STOP)) {
            assertEquals(action.name, "1970-01-01T00:00:00.100Z", stop.copy(action = action).offlineAt)
        }
        assertNull(stop.copy(action = Action.START).offlineAt)
    }

    @Test fun queuedAndConfirmedStopsSuppressOnlyTheOriginalSession() {
        for (action in listOf(Action.STOP, Action.OFFLINE_STOP)) {
            val queued = stop.copy(action = action)
            assertTrue(TimerCommand.stopped("session", null, queued))
            assertFalse(TimerCommand.stopped("new", null, queued))
        }
        assertTrue(TimerCommand.stopped("session", "session", null))
        assertFalse(TimerCommand.stopped("new", "session", null))
        assertFalse(TimerCommand.stopped("session", null, stop.copy(action = Action.BREAK)))
    }

    @Test fun uncertainStartOnlyReconciles() {
        val start = stop.copy(action = Action.START)
        assertEquals(Attempt.SEND, start.attempt("alice", 101, true, false))
        assertEquals(Attempt.RECONCILE, start.attempt("alice", 102, true, true))
        assertEquals(Attempt.RECONCILE, start.attempt("alice", 90000, true, false))
        assertEquals(Attempt.RECONCILE, start.attempt("alice", 102, false, false))
    }

    @Test fun handoffRotationAndLogout() {
        var disk: Login? = null
        var count = 0
        val owner = SessionOwner({ disk = it }, {
            assertEquals("rotate", it)
            count++
            a.copy(access = "new", refresh = "next", expires = 900)
        })
        owner.handoff(a)
        assertEquals(a, disk)
        val pool = Executors.newFixedThreadPool(4)
        try {
            pool.invokeAll(List(8) { Callable { owner.requireLogin("alice", 101) } })
                .forEach { assertEquals("new", it.get().access) }
        } finally {
            pool.shutdownNow()
        }
        owner.handoff(a)
        assertEquals("next", disk?.refresh)
        assertEquals(1, count)
        owner.replace(null)
        assertNull(disk)
        assertThrows(LoginRequired::class.java) { owner.requireLogin("alice", 150) }
    }

    @Test fun sessionOnlyAndAccountSwitch() {
        var disk: Login? = a
        val owner = SessionOwner({ disk = it }, { b.copy(expires = 500) }, a)
        owner.replace(b.copy(remember = false))
        assertNull(disk)
        assertThrows(LoginRequired::class.java) { owner.requireLogin("alice", 200) }
        assertFalse(owner.requireLogin("bob", 200).remember)
        assertNull(disk)
    }

    @Test fun expiredVersusTemporaryFailure() {
        val expired = SessionOwner({}, { throw Unauthorized() }, a)
        assertThrows(LoginRequired::class.java) { expired.requireLogin("alice", 101) }
        assertNull(expired.current)
        val offline = SessionOwner({}, { throw IOException() }, a)
        assertThrows(IOException::class.java) { offline.requireLogin("alice", 101) }
        assertEquals(a, offline.current)
    }
}
