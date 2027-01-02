package com.roost.academic.widget

import java.time.Instant
import java.time.ZoneId

// Mirrors computeWellbeingStats and Home: the full saved duration belongs
// to the local date on which the session started, across all teams.
internal class StudyDay(now: Instant, val zone: ZoneId) {
    private val date = now.atZone(zone).toLocalDate()
    val start: Instant = date.atStartOfDay(zone).toInstant()
    val end: Instant = date.plusDays(1).atStartOfDay(zone).toInstant()
    private val subjects = mutableMapOf<String, Long>()
    val total get() = duration(subjects.values.sum())
    val lines get() = subjects.entries.sortedByDescending { it.value }.take(4)
        .joinToString("\n") { it.key + " - " + duration(it.value) }

    fun add(subject: String, seconds: Long) {
        val name = subject.trim().ifEmpty { "Focus" }
        subjects[name] = subjects.getOrDefault(name, 0L) + seconds
    }

    private fun duration(seconds: Long) = when {
        seconds < 60 -> "${seconds}s"
        seconds < 3600 -> "${seconds / 60}m"
        else -> "${seconds / 3600}h ${(seconds / 60 % 60).toString().padStart(2, '0')}m"
    }
}
