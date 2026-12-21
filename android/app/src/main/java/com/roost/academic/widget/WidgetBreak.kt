package com.roost.academic.widget

import com.roost.academic.BuildConfig

internal class WidgetBreak(startMs: Long, nowMs: Long) {
    private val deadline = startMs + BuildConfig.BREAK_LIMIT_MS
    val expired = startMs > 0L && nowMs >= deadline
    val endMs = if (expired) deadline else nowMs
    val durationMs = if (startMs > 0L) (endMs - startMs).coerceAtLeast(0L) else 0L
}
