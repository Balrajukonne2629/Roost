package com.roost.academic.widget

import androidx.compose.ui.graphics.Color
import androidx.glance.color.ColorProvider

object RoostTheme {
    // Dark Palette (Roost Charcoal)
    val DarkBackground = Color(0xFF0B0F12)
    val DarkCard = Color(0xFF0F151D)
    val DarkCardElevated = Color(0xFF16212C)
    val DarkBorder = Color(0xFF222B35)
    val DarkTextPrimary = Color(0xFFF2F5F7)
    val DarkTextSecondary = Color(0xFF89929C)
    val DarkTextMuted = Color(0xFF59626B)
    val DarkAccent = Color(0xFF2997FF)
    val DarkAccentGreen = Color(0xFF22C98A)
    val DarkAccentOrange = Color(0xFFF5A623)
    val DarkAccentDestructive = Color(0xFFEF4444)

    // Light Palette (Roost Clean Modern)
    val LightBackground = Color(0xFFF8F9FA)
    val LightCard = Color(0xFFFFFFFF)
    val LightCardElevated = Color(0xFFF0F3F6)
    val LightBorder = Color(0xFFE2E8F0)
    val LightTextPrimary = Color(0xFF0F172A)
    val LightTextSecondary = Color(0xFF475569)
    val LightTextMuted = Color(0xFF94A3B8)
    val LightAccent = Color(0xFF0284C7)
    val LightAccentGreen = Color(0xFF10B981)
    val LightAccentOrange = Color(0xFFD97706)
    val LightAccentDestructive = Color(0xFFDC2626)

    val BackgroundColors = ColorProvider(
        day = LightCard,
        night = DarkCard
    )

    val ElevatedColors = ColorProvider(
        day = LightCardElevated,
        night = DarkCardElevated
    )

    val TextPrimaryColors = ColorProvider(
        day = LightTextPrimary,
        night = DarkTextPrimary
    )

    val TextSecondaryColors = ColorProvider(
        day = LightTextSecondary,
        night = DarkTextSecondary
    )

    val TextMutedColors = ColorProvider(
        day = LightTextMuted,
        night = DarkTextMuted
    )

    val AccentColors = ColorProvider(
        day = LightAccent,
        night = DarkAccent
    )

    val GreenColors = ColorProvider(
        day = LightAccentGreen,
        night = DarkAccentGreen
    )

    val OrangeColors = ColorProvider(
        day = LightAccentOrange,
        night = DarkAccentOrange
    )

    val DestructiveColors = ColorProvider(
        day = LightAccentDestructive,
        night = DarkAccentDestructive
    )

    val CategoryColors = listOf(
        Color(0xFF2997FF),
        Color(0xFF22C98A),
        Color(0xFFF5A623),
        Color(0xFF8B5CF6),
        Color(0xFF06B6D4),
        Color(0xFFEC4899),
        Color(0xFF10B981)
    )
}
