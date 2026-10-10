package com.roost.academic.widget

import android.content.Context
import android.content.Intent
import android.net.Uri
import androidx.compose.runtime.Composable
import androidx.compose.ui.unit.DpSize
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.glance.GlanceId
import androidx.glance.GlanceModifier
import androidx.glance.GlanceTheme
import androidx.glance.LocalContext
import androidx.glance.action.clickable
import androidx.glance.appwidget.GlanceAppWidget
import androidx.glance.appwidget.GlanceAppWidgetReceiver
import androidx.glance.appwidget.SizeMode
import androidx.glance.appwidget.action.actionStartActivity
import androidx.glance.appwidget.cornerRadius
import androidx.glance.appwidget.provideContent
import androidx.glance.background
import androidx.glance.layout.Alignment
import androidx.glance.layout.Box
import androidx.glance.layout.Column
import androidx.glance.layout.Spacer
import androidx.glance.layout.fillMaxSize
import androidx.glance.layout.height
import androidx.glance.layout.padding
import androidx.glance.text.FontFamily
import androidx.glance.text.FontWeight
import androidx.glance.text.Text
import androidx.glance.text.TextStyle

class RoostCurrentSessionWidget : GlanceAppWidget() {

    companion object {
        val SMALL_BOX = DpSize(120.dp, 80.dp)
        val MEDIUM_HORIZONTAL = DpSize(200.dp, 80.dp)
        val LARGE_HORIZONTAL = DpSize(280.dp, 100.dp)
    }

    override val sizeMode: SizeMode = SizeMode.Responsive(
        setOf(SMALL_BOX, MEDIUM_HORIZONTAL, LARGE_HORIZONTAL)
    )

    override suspend fun provideGlance(context: Context, id: GlanceId) {
        if (RoostWidgetStore.isSessionRunning(context)) {
            RoostWidgetStore.scheduleNextMinuteUpdate(context)
        }
        provideContent {
            GlanceTheme {
                CurrentSessionWidgetContent()
            }
        }
    }

    @Composable
    private fun CurrentSessionWidgetContent() {
        val context = LocalContext.current
        val snapshot = RoostWidgetStore.getFocusWidgetSnapshot(context)

        val isActive = snapshot.isActive
        val isPaused = snapshot.isPaused
        val subject = snapshot.displaySubject
        val elapsedHuman = RoostWidgetStore.formatHumanDuration(snapshot.elapsedFocusSec)

        Box(
            modifier = GlanceModifier
                .fillMaxSize()
                .background(RoostTheme.BackgroundColors)
                .cornerRadius(16.dp)
                .padding(horizontal = 12.dp, vertical = 10.dp)
                .clickable(actionStartActivity(Intent(Intent.ACTION_VIEW, Uri.parse("roost://app/timer")))),
            contentAlignment = Alignment.Center
        ) {
            Column(
                modifier = GlanceModifier.fillMaxSize(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalAlignment = Alignment.CenterHorizontally
            ) {
                // Header line: Focus · Subject
                Text(
                    text = if (isActive) "Focus · $subject" else "Focus",
                    maxLines = 1,
                    style = TextStyle(
                        color = if (isActive) RoostTheme.AccentColors else RoostTheme.TextSecondaryColors,
                        fontSize = 11.sp,
                        fontWeight = FontWeight.Medium
                    )
                )

                Spacer(modifier = GlanceModifier.height(3.dp))

                if (isActive) {
                    // Timer in minutes-only compact format (e.g. "24m", "1h 05m")
                    Text(
                        text = elapsedHuman,
                        style = TextStyle(
                            color = RoostTheme.TextPrimaryColors,
                            fontSize = 24.sp,
                            fontWeight = FontWeight.Bold,
                            fontFamily = FontFamily.Monospace
                        )
                    )

                    if (isPaused) {
                        Spacer(modifier = GlanceModifier.height(2.dp))
                        Text(
                            text = "PAUSED",
                            style = TextStyle(
                                color = RoostTheme.PausedColors,
                                fontSize = 9.sp,
                                fontWeight = FontWeight.Bold
                            )
                        )
                    }
                } else {
                    Text(
                        text = "No active session",
                        style = TextStyle(
                            color = RoostTheme.TextSecondaryColors,
                            fontSize = 12.sp,
                            fontWeight = FontWeight.Normal
                        )
                    )
                }
            }
        }
    }
}

class RoostCurrentSessionWidgetReceiver : GlanceAppWidgetReceiver() {
    override val glanceAppWidget: GlanceAppWidget = RoostCurrentSessionWidget()
}
