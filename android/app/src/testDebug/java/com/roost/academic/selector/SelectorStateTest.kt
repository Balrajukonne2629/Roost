package com.roost.academic.selector

import org.junit.Assert.*
import org.junit.Test

class SelectorStateTest {
    @Test fun sampleCountsAndModeCycle() {
        var state = SelectorState()
        for (size in listOf(3, 12, 0, 1)) {
            assertEquals(size, state.subjects.size)
            for (mode in Mode.entries) {
                assertEquals(mode, state.mode)
                assertEquals(state, SelectorState.restore(state.key))
                assertEquals(state, state.pick(-1))
                assertEquals(state, state.pick(size))
                if (size <= 1) {
                    assertEquals(-1, state.neighbor(1))
                    assertEquals(-1, state.neighbor(-1))
                }
                state = state.cycleMode()
            }
            state = state.cycleSize()
        }
        assertEquals(SelectorState(), state)
    }

    @Test fun explicitTapSurvivesModeChangesAndRepositioning() {
        val original = SelectorState().cycleSize()
        val picked = original.pick(6)
        assertTrue(picked.subjects[picked.selected].length > 40)
        assertEquals(5, picked.scrollTarget)
        assertEquals(6, picked.cycleMode().cycleMode().selected)
        assertEquals(1, original.selected)
        assertEquals(11, picked.pick(0).neighbor(-1))
        assertEquals(0, picked.pick(11).neighbor(1))
        assertEquals(0, picked.pick(0).scrollTarget)
    }

    @Test fun invalidSnapshotsCannotIndexMissingSubjects() {
        for (bad in listOf(null, "LIST/0/0", "STACK/1/2", "WHEEL/3/-1", "LIST/99/1", "bad"))
            assertEquals(SelectorState(), SelectorState.restore(bad))
    }
}
