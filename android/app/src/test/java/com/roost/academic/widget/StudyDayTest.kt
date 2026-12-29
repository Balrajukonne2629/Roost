package com.roost.academic.widget

import org.junit.Assert.assertEquals
import org.junit.Test
import java.time.Duration
import java.time.Instant
import java.time.ZoneId

class StudyDayTest {
    @Test fun profileZoneAndWholeMinutes() {
        val day = StudyDay(Instant.parse("2026-12-24T20:00:00Z"), ZoneId.of("Asia/Kolkata"))
        assertEquals(Instant.parse("2026-12-24T18:30:00Z"), day.start)
        assertEquals(Instant.parse("2026-12-25T18:30:00Z"), day.end)
        assertEquals("0s", day.total)
        day.add("DBMS", 89)
        day.add("DBMS", 89)
        day.add("OS", 62)
        assertEquals("4m", day.total)
        assertEquals("DBMS - 2m\nOS - 1m", day.lines)
    }

    @Test fun totalsAndSubjectsUseTheSameUnits() {
        for ((seconds, expected) in mapOf(30L to "30s", 59L to "59s", 60L to "1m",
            2700L to "45m", 3599L to "59m", 3600L to "1h 00m", 7500L to "2h 05m")) {
            val day = StudyDay(Instant.EPOCH, ZoneId.of("UTC"))
            day.add("Math", seconds)
            assertEquals(expected, day.total)
            assertEquals("Math - $expected", day.lines)
        }
    }

    @Test fun localMidnightTracksDaylightSaving() {
        for ((date, hours) in mapOf("2026-03-08" to 23L, "2026-11-01" to 25L)) {
            val day = StudyDay(Instant.parse(date + "T12:00:00Z"), ZoneId.of("America/New_York"))
            assertEquals(hours, Duration.between(day.start, day.end).toHours())
        }
    }

    @Test fun aggregateBeforeFormattingAndIncludeAllSubjects() {
        val day = StudyDay(Instant.EPOCH, ZoneId.of("UTC"))
        repeat(5) { day.add("Subject $it", 18) }
        assertEquals("1m", day.total)
        assertEquals(4, day.lines.lines().size)
    }
}
