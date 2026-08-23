package com.roost.academic.widget

import androidx.compose.ui.graphics.Color
import androidx.glance.unit.ColorProvider
import com.roost.academic.R


/**
 * Roost Modern Design System Tokens (DESIGN.md / OKLCH equivalent)
 * Responsive dark/light theme tokens matching Tailwind v4 slate palette.
 *
 * Colors are resolved via @ColorRes: light values in res/values/widget_colors.xml,
 * dark overrides in res/values-night/widget_colors.xml.
 * Android picks the correct set at widget render time — no Composable context needed.
 */
object RoostTheme {
    // Static Color constants kept for CategoryColors usage only
    // Dark Palette (Roost Obsidian Slate)
    val DarkBackground = Color(0xFF020617)
    val DarkCard = Color(0xFF0F172A)
    val DarkCardElevated = Color(0xFF1E293B)
    val DarkBorder = Color(0xFF334155)
    val DarkTextPrimary = Color(0xFFF1F5F9)
    val DarkTextSecondary = Color(0xFF94A3B8)
    val DarkTextMuted = Color(0xFF64748B)
    val DarkAccent = Color(0xFF3B82F6)
    val DarkStudying = Color(0xFF10B981)
    val DarkPaused = Color(0xFFF59E0B)
    val DarkCoding = Color(0xFF6366F1)
    val DarkReading = Color(0xFF06B6D4)
    val DarkDestructive = Color(0xFFEF4444)

    // Light Palette (Roost Clean Studio)
    val LightBackground = Color(0xFFF8FAFC)
    val LightCard = Color(0xFFFFFFFF)
    val LightCardElevated = Color(0xFFF1F5F9)
    val LightBorder = Color(0xFFE2E8F0)
    val LightTextPrimary = Color(0xFF0F172A)
    val LightTextSecondary = Color(0xFF475569)
    val LightTextMuted = Color(0xFF94A3B8)
    val LightAccent = Color(0xFF2563EB)
    val LightStudying = Color(0xFF059669)
    val LightPaused = Color(0xFFD97706)
    val LightCoding = Color(0xFF4F46E5)
    val LightReading = Color(0xFF0891B2)
    val LightDestructive = Color(0xFFDC2626)

    // Adaptive ColorProviders — resolved by Android from values/ vs values-night/ at render time
    val BackgroundColors = ColorProvider(R.color.widget_background)
    val ElevatedColors = ColorProvider(R.color.widget_elevated)
    val BorderColors = ColorProvider(R.color.widget_border)
    val TextPrimaryColors = ColorProvider(R.color.widget_text_primary)
    val TextSecondaryColors = ColorProvider(R.color.widget_text_secondary)
    val TextMutedColors = ColorProvider(R.color.widget_text_muted)
    val AccentColors = ColorProvider(R.color.widget_accent)
    val StudyingColors = ColorProvider(R.color.widget_studying)
    val PausedColors = ColorProvider(R.color.widget_paused)
    val CodingColors = ColorProvider(R.color.widget_coding)
    val ReadingColors = ColorProvider(R.color.widget_reading)
    val DestructiveColors = ColorProvider(R.color.widget_destructive)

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
