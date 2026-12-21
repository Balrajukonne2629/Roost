package com.roost.academic.widget

import org.junit.Assert.*
import org.junit.Test

class WidgetBreakTest {
    @Test fun deadlineAndRecovery() {
        val start = 60000L
        assertFalse(WidgetBreak(start, start + 7199000L).expired)
        for (seconds in listOf(7200L, 7201L, 43200L, 259200L)) {
            val active = WidgetBreak(start, start + seconds * 1000L)
            assertTrue(active.expired)
            assertEquals(7260000L, active.endMs)
            assertEquals(7200000L, active.durationMs)
            assertEquals(60000L, active.endMs - active.durationMs)
        }
    }

    @Test fun noBreakDoesNotExpire() {
        val none = WidgetBreak(0L, 259200000L)
        assertFalse(none.expired)
        assertEquals(0L, none.durationMs)
        assertEquals(259200000L, none.endMs)
    }
}
