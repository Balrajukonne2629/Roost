package com.roost.academic.widget

import org.junit.Assert.*
import org.junit.Test

class OfflineFocusTest {
    @Test fun startAndStopStayLocalUntilSaved() {
        assertEquals(Action.LOCAL_START, TimerCommand.accept(true, false, false, false))
        assertNull(TimerCommand.accept(true, false, true, false))
        val command = TimerCommand(Action.SAVE_LOCAL, "alice", "A", "session", "Math", 0, 31000)
        assertTrue(command.isStop)
        assertTrue(TimerCommand.stopped("session", null, command))
        assertNull(TimerCommand.accept(false, true, true, true))
        assertEquals(Attempt.SEND, command.attempt("alice", 60000, true, true))
        assertEquals(Attempt.WAIT_FOR_LOGIN, command.attempt("bob", 60000, true, true))
        assertEquals(30L, OfflineFocus(1000).focusSeconds(command.at))
    }

    @Test fun lostResponseRetriesOnlyConfirmTheOriginalEntry() {
        val rows = mutableSetOf<String>()
        val insert = {
            if (!rows.add("one")) throw ApiFailure(409, "23505")
            throw java.io.IOException("lost response")
        }
        assertThrows(java.io.IOException::class.java) { insertHistoryOnce(insert) { true } }
        insertHistoryOnce(insert) { rows.contains("one") }
        assertEquals(1, rows.size)
        assertThrows(IllegalStateException::class.java) { insertHistoryOnce(insert) { false } }
        assertThrows(ApiFailure::class.java) {
            insertHistoryOnce({ throw ApiFailure(403, "42501") }) { true }
        }
    }

    @Test fun stopDuringBreakAndAfterResumeExcludeBreakTime() {
        val paused = OfflineFocus(1000).transition(31000)
        assertEquals(30L, paused.focusSeconds(41000))
        assertEquals(10000L, paused.elapsedBreaks(41000))
        val resumed = paused.transition(41500)
        assertEquals("00:00:10.500", resumed.interval())
        assertEquals(1, resumed.count)
        assertEquals(60L, resumed.focusSeconds(71500))
        assertEquals(21600L, resumed.focusSeconds(99999999))
        assertEquals(7200000L, paused.elapsedBreaks(99999999))
        assertThrows(IllegalArgumentException::class.java) { paused.transition(paused.deadline) }
    }
}
