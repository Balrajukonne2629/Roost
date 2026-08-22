package com.roost.academic.widget

import androidx.compose.ui.graphics.Color
import androidx.glance.unit.ColorProvider

/**
 * Roost Modern Design System Tokens (DESIGN.md / OKLCH equivalent)
 * Responsive dark/light theme tokens matching Tailwind v4 slate palette.
 */
object RoostTheme {
    // Dark Palette (Roost Obsidian Slate)
    val DarkBackground = Color(0xFF020617) // Slate 950
    val DarkCard = Color(0xFF0F172A)       // Slate 900
    val DarkCardElevated = Color(0xFF1E293B) // Slate 800
    val DarkBorder = Color(0xFF334155)     // Slate 700
    val DarkBorderSubtle = Color(0xFF1E293B)
    val DarkTextPrimary = Color(0xFFF1F5F9)  // Slate 100
    val DarkTextSecondary = Color(0xFF94A3B8) // Slate 400
    val DarkTextMuted = Color(0xFF64748B)     // Slate 500
    val DarkAccent = Color(0xFF3B82F6)        // Blue 500
    val DarkStudying = Color(0xFF10B981)      // Emerald 500
    val DarkPaused = Color(0xFFF59E0B)        // Amber 500
    val DarkCoding = Color(0xFF6366F1)        // Indigo 500
    val DarkReading = Color(0xFF06B6D4)       // Cyan 500
    val DarkDestructive = Color(0xFFEF4444)   // Rose 500

    // Light Palette (Roost Clean Studio)
    val LightBackground = Color(0xFFF8FAFC) // Slate 50
    val LightCard = Color(0xFFFFFFFF)       // Pure White
    val LightCardElevated = Color(0xFFF1F5F9) // Slate 100
    val LightBorder = Color(0xFFE2E8F0)     // Slate 200
    val LightBorderSubtle = Color(0xFFF1F5F9)
    val LightTextPrimary = Color(0xFF0F172A)  // Slate 900
    val LightTextSecondary = Color(0xFF475569) // Slate 600
    val LightTextMuted = Color(0xFF94A3B8)     // Slate 400
    val LightAccent = Color(0xFF2563EB)        // Blue 600
    val LightStudying = Color(0xFF059669)      // Emerald 600
    val LightPaused = Color(0xFFD97706)        // Amber 600
    val LightCoding = Color(0xFF4F46E5)        // Indigo 600
    val LightReading = Color(0xFF0891B2)       // Cyan 600
    val LightDestructive = Color(0xFFDC2626)   // Red 600

    val BackgroundColors = ColorProvider(DarkCard)
    val ElevatedColors = ColorProvider(DarkCardElevated)
    val BorderColors = ColorProvider(DarkBorder)
    val TextPrimaryColors = ColorProvider(DarkTextPrimary)
    val TextSecondaryColors = ColorProvider(DarkTextSecondary)
    val TextMutedColors = ColorProvider(DarkTextMuted)
    val AccentColors = ColorProvider(DarkAccent)
    val StudyingColors = ColorProvider(DarkStudying)
    val PausedColors = ColorProvider(DarkPaused)
    val CodingColors = ColorProvider(DarkCoding)
    val ReadingColors = ColorProvider(DarkReading)
    val DestructiveColors = ColorProvider(DarkDestructive)

    fun getStatusColor(status: String): ColorProvider {
        return when (status.lowercase()) {
            "studying", "online" -> StudyingColors
            "paused", "break" -> PausedColors
            "coding" -> CodingColors
            "reading" -> ReadingColors
            else -> TextMutedColors
        }
    }

    val CategoryColors = listOf(
        Color(0xFF3B82F6), // Blue
        Color(0xFF10B981), // Emerald
        Color(0xFFF59E0B), // Amber
        Color(0xFF6366F1), // Indigo
        Color(0xFF06B6D4), // Cyan
        Color(0xFFEC4899), // Pink
        Color(0xFF8B5CF6)  // Purple
    )
}
