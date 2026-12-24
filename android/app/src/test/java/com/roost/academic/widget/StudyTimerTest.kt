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

    @Test fun doubleTapsAndOfflineStart() {
        assertEquals(Action.START, TimerCommand.accept(true, true, false, false))
        assertNull(TimerCommand.accept(true, true, false, true))
        assertNull(TimerCommand.accept(true, true, true, false))
        assertNull(TimerCommand.accept(true, false, false, false))
        assertNull(TimerCommand.accept(false, true, true, true))
        assertNull(TimerCommand.accept(false, true, false, false))
    }

    @Test fun retryAndAccountIsolation() {
        assertEquals(Attempt.SEND, stop.attempt("alice", 101, true, false))
        assertEquals(Attempt.SEND, stop.attempt("alice", 200, true, true))
        assertEquals(Attempt.WAIT_FOR_LOGIN, stop.attempt("bob", 300, true, true))
        assertEquals(Attempt.WAIT_FOR_LOGIN, stop.attempt(null, 400, true, true))
        val offline = stop.copy(action = TimerCommand.accept(false, false, true, false)!!)
        assertEquals(Attempt.HOLD, offline.attempt("alice", 500, true, false))
        assertEquals(4, offline.seq)
        assertEquals(100L, offline.at)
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
