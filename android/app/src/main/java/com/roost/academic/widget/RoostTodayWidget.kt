package com.roost.academic.widget

import android.content.Context
import androidx.compose.runtime.Composable
import androidx.compose.ui.unit.DpSize
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.glance.Button
import androidx.glance.ButtonDefaults
import androidx.glance.GlanceId
import androidx.glance.GlanceModifier
import androidx.glance.GlanceTheme
import androidx.glance.LocalContext
import androidx.glance.action.ActionParameters
import androidx.glance.action.actionParametersOf
import androidx.glance.action.actionStartActivity
import androidx.glance.action.clickable
import androidx.glance.appwidget.GlanceAppWidget
import androidx.glance.appwidget.GlanceAppWidgetReceiver
import androidx.glance.appwidget.SizeMode
import androidx.glance.appwidget.action.ActionCallback
import androidx.glance.appwidget.action.actionRunCallback
import androidx.glance.appwidget.cornerRadius
import androidx.glance.appwidget.provideContent
import androidx.glance.background
import androidx.glance.layout.Alignment
import androidx.glance.layout.Box
import androidx.glance.layout.Column
import androidx.glance.layout.Row
import androidx.glance.layout.Spacer
import androidx.glance.layout.fillMaxSize
import androidx.glance.layout.fillMaxWidth
import androidx.glance.layout.height
import androidx.glance.layout.padding
import androidx.glance.layout.width
import androidx.glance.text.FontFamily
import androidx.glance.text.FontWeight
import androidx.glance.text.Text
import androidx.glance.text.TextStyle
import com.roost.academic.MainActivity

class RoostTodayWidget : GlanceAppWidget() {

    companion object {
        val LARGE_COMMAND_CENTER = DpSize(260.dp, 200.dp)
        val EXTRA_LARGE = DpSize(320.dp, 260.dp)

        val PARAM_ROUTE = ActionParameters.Key<String>("route")
    }

    override val sizeMode: SizeMode = SizeMode.Responsive(
        setOf(LARGE_COMMAND_CENTER, EXTRA_LARGE)
    )

    override suspend fun provideGlance(context: Context, id: GlanceId) {
        provideContent {
            GlanceTheme {
                TodayWidgetContent()
            }
        }
    }

    @Composable
    private fun TodayWidgetContent() {
        val context = LocalContext.current
        val isAuth = RoostWidgetStore.isAuthenticated(context)
        if (!isAuth) {
            SignedOutView()
            return
        }

        val isActive = RoostWidgetStore.isSessionActive(context)
        val isRunning = RoostWidgetStore.isSessionRunning(context)
        val isPaused = RoostWidgetStore.isSessionPaused(context)
        val status = RoostWidgetStore.getStatus(context)
        val currentSubject = RoostWidgetStore.getSubject(context).ifEmpty { "General Study" }

        val inFlightSec = if (isRunning) RoostWidgetStore.getElapsedFocusSeconds(context) else 0L
        val loggedTodaySec = RoostWidgetStore.getTodayFocusSeconds(context)
        val totalTodaySec = loggedTodaySec + inFlightSec

        val formattedToday = RoostWidgetStore.formatHumanDuration(totalTodaySec)
        val breakdownList = RoostWidgetStore.getTodayBreakdown(context)
        val streakDays = RoostWidgetStore.getStreakDays(context)

        Box(
            modifier = GlanceModifier
                .fillMaxSize()
                .background(RoostTheme.BackgroundColors)
                .cornerRadius(16.dp)
                .padding(12.dp)
                .clickable(actionStartActivity<MainActivity>(actionParametersOf(PARAM_ROUTE to "roost://app/tasks"))),
            contentAlignment = Alignment.TopStart
        ) {
            Column(modifier = GlanceModifier.fillMaxSize()) {
                // Header Row
                Row(
                    modifier = GlanceModifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Box(
                        modifier = GlanceModifier
                            .background(RoostTheme.getStatusColor(status))
                            .cornerRadius(4.dp)
                            .padding(horizontal = 6.dp, vertical = 2.dp)
                    ) {
                        Text(
                            text = if (isRunning) "STUDYING" else if (isPaused) "PAUSED" else "ROOST TODAY",
                            style = TextStyle(
                                color = RoostTheme.TextPrimaryColors,
                                fontSize = 9.sp,
                                fontWeight = FontWeight.Bold
                            )
                        )
                    }

                    Spacer(modifier = GlanceModifier.defaultWeight())

                    if (streakDays > 0) {
                        Text(
                            text = "🔥 ${streakDays}d Streak",
                            style = TextStyle(
                                color = RoostTheme.PausedColors,
                                fontSize = 10.sp,
                                fontWeight = FontWeight.Bold
                            )
                        )
                        Spacer(modifier = GlanceModifier.width(6.dp))
                    }

                    Box(
                        modifier = GlanceModifier
                            .cornerRadius(6.dp)
                            .padding(2.dp)
                            .clickable(actionRunCallback<RefreshTodayActionCallback>())
                    ) {
                        Text(
                            text = "↻",
                            style = TextStyle(
                                color = RoostTheme.AccentColors,
                                fontSize = 12.sp,
                                fontWeight = FontWeight.Bold
                            )
                        )
                    }
                }

                Spacer(modifier = GlanceModifier.height(4.dp))

                // Hero Focus Stat
                Row(
                    modifier = GlanceModifier.fillMaxWidth(),
                    verticalAlignment = Alignment.Bottom
                ) {
                    Text(
                        text = formattedToday,
                        style = TextStyle(
                            color = RoostTheme.TextPrimaryColors,
                            fontSize = 22.sp,
                            fontWeight = FontWeight.Bold,
                            fontFamily = FontFamily.Monospace
                        )
                    )
                    Spacer(modifier = GlanceModifier.width(6.dp))
                    Text(
                        text = "Total Focus",
                        style = TextStyle(
                            color = RoostTheme.TextSecondaryColors,
                            fontSize = 11.sp,
                            fontWeight = FontWeight.Medium
                        )
                    )
                }

                Spacer(modifier = GlanceModifier.height(6.dp))

                // Subject Breakdown
                Column(modifier = GlanceModifier.fillMaxWidth().defaultWeight()) {
                    if (breakdownList.isEmpty()) {
                        Box(
                            modifier = GlanceModifier
                                .fillMaxWidth()
                                .background(RoostTheme.ElevatedColors)
                                .cornerRadius(8.dp)
                                .padding(8.dp)
                        ) {
                            Text(
                                text = "No sessions logged today yet",
                                style = TextStyle(
                                    color = RoostTheme.TextMutedColors,
                                    fontSize = 11.sp
                                )
                            )
                        }
                    } else {
                        breakdownList.take(3).forEach { item ->
                            val dur = RoostWidgetStore.formatHumanDuration(item.totalFocusSeconds)
                            Row(
                                modifier = GlanceModifier
                                    .fillMaxWidth()
                                    .padding(vertical = 1.5.dp),
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                Text(
                                    text = item.name,
                                    maxLines = 1,
                                    style = TextStyle(
                                        color = RoostTheme.TextPrimaryColors,
                                        fontSize = 11.sp,
                                        fontWeight = FontWeight.Medium
                                    ),
                                    modifier = GlanceModifier.defaultWeight()
                                )
                                Text(
                                    text = "$dur (${item.percent}%)",
                                    style = TextStyle(
                                        color = RoostTheme.TextSecondaryColors,
                                        fontSize = 10.sp,
                                        fontFamily = FontFamily.Monospace
                                    )
                                )
                            }
                        }
                    }
                }

                Spacer(modifier = GlanceModifier.height(4.dp))

                // Direct Action Buttons
                if (!isActive) {
                    Button(
                        text = "▶ START FOCUS",
                        onClick = actionRunCallback<StartFocusActionCallback>(
                            actionParametersOf(RoostFocusWidget.PARAM_SUBJECT to currentSubject)
                        ),
                        colors = ButtonDefaults.buttonColors(
                            backgroundColor = RoostTheme.AccentColors,
                            contentColor = RoostTheme.TextPrimaryColors
                        ),
                        modifier = GlanceModifier.height(34.dp).fillMaxWidth()
                    )
                } else {
                    Row(modifier = GlanceModifier.fillMaxWidth()) {
                        if (isRunning) {
                            Button(
                                text = "⏸ PAUSE",
                                onClick = actionRunCallback<PauseFocusActionCallback>(),
                                colors = ButtonDefaults.buttonColors(
                                    backgroundColor = RoostTheme.ElevatedColors,
                                    contentColor = RoostTheme.TextPrimaryColors
                                ),
                                modifier = GlanceModifier.height(32.dp).defaultWeight()
                            )
                        } else {
                            Button(
                                text = "▶ RESUME",
                                onClick = actionRunCallback<ResumeFocusActionCallback>(),
                                colors = ButtonDefaults.buttonColors(
                                    backgroundColor = RoostTheme.StudyingColors,
                                    contentColor = RoostTheme.TextPrimaryColors
                                ),
                                modifier = GlanceModifier.height(32.dp).defaultWeight()
                            )
                        }
                        Spacer(modifier = GlanceModifier.width(6.dp))
                        Button(
                            text = "■ STOP",
                            onClick = actionRunCallback<StopFocusActionCallback>(),
                            colors = ButtonDefaults.buttonColors(
                                backgroundColor = RoostTheme.DestructiveColors,
                                contentColor = RoostTheme.TextPrimaryColors
                            ),
                            modifier = GlanceModifier.height(32.dp).defaultWeight()
                        )
                    }
                }
            }
        }
    }

    @Composable
    private fun SignedOutView() {
        Column(
            modifier = GlanceModifier
                .fillMaxSize()
                .background(RoostTheme.BackgroundColors)
                .cornerRadius(16.dp)
                .padding(14.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalAlignment = Alignment.CenterHorizontally
        ) {
            Text(
                text = "ROOST TODAY",
                style = TextStyle(
                    color = RoostTheme.TextPrimaryColors,
                    fontSize = 13.sp,
                    fontWeight = FontWeight.Bold
                )
            )
            Spacer(modifier = GlanceModifier.height(2.dp))
            Text(
                text = "Sign in to access your widgets",
                style = TextStyle(
                    color = RoostTheme.TextSecondaryColors,
                    fontSize = 11.sp
                )
            )
            Spacer(modifier = GlanceModifier.height(8.dp))
            Button(
                text = "OPEN ROOST",
                onClick = actionStartActivity<MainActivity>(actionParametersOf(PARAM_ROUTE to "roost://app/tasks")),
                colors = ButtonDefaults.buttonColors(
                    backgroundColor = RoostTheme.AccentColors,
                    contentColor = RoostTheme.TextPrimaryColors
                ),
                modifier = GlanceModifier.height(32.dp)
            )
        }
    }
}

class RefreshTodayActionCallback : ActionCallback {
    override suspend fun onAction(
        context: Context,
        glanceId: GlanceId,
        parameters: ActionParameters
    ) {
        RoostWidgetStore.refreshAllWidgets(context)
    }
}

class RoostTodayWidgetReceiver : GlanceAppWidgetReceiver() {
    override val glanceAppWidget: GlanceAppWidget = RoostTodayWidget()
}
