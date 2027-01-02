package com.roost.academic.selector

internal enum class Mode { LIST, STACK, WHEEL }

internal data class SelectorState(val mode: Mode = Mode.LIST, val count: Int = 3, val selected: Int = 1) {
    companion object {
        private val samples = listOf(
            "Mathematics", "DBMS", "Operating Systems", "Physics", "Linear Algebra",
            "Computer Networks", "Engineering Mathematics and Computational Methods",
            "Chemistry", "Algorithms", "Advanced Database Management Systems",
            "Digital Logic", "Probability and Statistics"
        )
        private val sizes = listOf(0, 1, 3, samples.size)

        fun restore(value: String?): SelectorState {
            val parts = value?.split('/') ?: return SelectorState()
            if (parts.size != 3) return SelectorState()
            val mode = Mode.entries.find { it.name == parts[0] } ?: return SelectorState()
            val count = parts[1].toIntOrNull()?.takeIf { it in sizes } ?: return SelectorState()
            val index = parts[2].toIntOrNull() ?: return SelectorState()
            return if (index in 0 until count || (count == 0 && index == -1))
                SelectorState(mode, count, index) else SelectorState()
        }
    }

    val key get() = "$mode/$count/$selected"
    val subjects get() = samples.take(count)
    val scrollTarget get() = (selected - 1).coerceAtLeast(0)

    fun cycleMode() = copy(mode = Mode.entries[(mode.ordinal + 1) % Mode.entries.size])
    fun cycleSize(): SelectorState {
        val size = sizes[(sizes.indexOf(count) + 1) % sizes.size]
        return copy(count = size, selected = minOf(1, size - 1))
    }
    fun pick(index: Int) = if (index in 0 until count) copy(selected = index) else this
    fun neighbor(delta: Int) = if (count > 1) (selected + delta + count) % count else -1
}
