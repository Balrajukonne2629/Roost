package com.roost.academic.widget

import android.content.Context
import android.content.Intent
import android.net.Uri
import androidx.compose.runtime.Composable
import androidx.compose.ui.unit.DpSize
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.glance.Button
import androidx.glance.ButtonDefaults
import androidx.glance.GlanceId
import androidx.glance.GlanceModifier
import androidx.glance.GlanceTheme
import androidx.glance.Image
import androidx.glance.ImageProvider
import androidx.glance.LocalContext
import androidx.glance.LocalSize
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
import androidx.glance.layout.fillMaxHeight
import androidx.glance.layout.fillMaxSize
import androidx.glance.layout.fillMaxWidth
import androidx.glance.layout.height
import androidx.glance.layout.padding
import androidx.glance.layout.size
import androidx.glance.layout.width
import androidx.glance.text.FontFamily
import androidx.glance.text.FontWeight
import androidx.glance.text.Text
import androidx.glance.text.TextStyle
import com.roost.academic.MainActivity
import com.roost.academic.R

class RoostFocusWidget : GlanceAppWidget() {

    companion object {
        val SMALL_SQUARE = DpSize(140.dp, 130.dp)
        val MEDIUM_HORIZONTAL = DpSize(260.dp, 130.dp)
        val LARGE_RECTANGLE = DpSize(280.dp, 220.dp)

        val PARAM_SUBJECT = ActionParameters.Key<String>("param_subject")
        val PARAM_ROUTE = ActionParameters.Key<String>("route")
    }

    override val sizeMode: SizeMode = SizeMode.Responsive(
        setOf(SMALL_SQUARE, MEDIUM_HORIZONTAL, LARGE_RECTANGLE)
    )

    override suspend fun provideGlance(context: Context, id: GlanceId) {
        provideContent {
            GlanceTheme {
                FocusWidgetContent()
            }
        }
    }

    @Composable
    private fun FocusWidgetContent() {
        val context = LocalContext.current
        val size = LocalSize.current

        val isAuth = RoostWidgetStore.isAuthenticated(context)
        if (!isAuth) {
            SignedOutView(context)
            return
        }

        val isActive = RoostWidgetStore.isSessionActive(context)
        val isRunning = RoostWidgetStore.isSessionRunning(context)
        val isPaused = RoostWidgetStore.isSessionPaused(context)
        val subject = RoostWidgetStore.getSubject(context).ifEmpty { "DSA" }
        val elapsedSec = RoostWidgetStore.getElapsedFocusSeconds(context)
        val elapsedText = RoostWidgetStore.formatDurationHms(elapsedSec)

        val isCompact = size.width < 220.dp

        Box(
            modifier = GlanceModifier
                .fillMaxSize()
                .background(RoostTheme.BackgroundColors)
                .cornerRadius(22.dp)
                .padding(14.dp)
                .clickable(actionStartActivity<MainActivity>(actionParametersOf(PARAM_ROUTE to "roost://app/timer"))),
            contentAlignment = Alignment.Center
        ) {
            if (isCompact) {
                CompactFocusLayout(
                    context = context,
                    isActive = isActive,
                    isRunning = isRunning,
                    isPaused = isPaused,
                    subject = subject,
                    elapsedText = elapsedText
                )
            } else {
                MediumFocusLayout(
                    context = context,
                    isActive = isActive,
                    isRunning = isRunning,
                    isPaused = isPaused,
                    subject = subject,
                    elapsedText = elapsedText
                )
            }
        }
    }

    @Composable
    private fun CompactFocusLayout(
        context: Context,
        isActive: Boolean,
        isRunning: Boolean,
        isPaused: Boolean,
        subject: String,
        elapsedText: String
    ) {
        Column(
            modifier = GlanceModifier.fillMaxSize(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalAlignment = Alignment.CenterHorizontally
        ) {
            // Header
            Row(
                modifier = GlanceModifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalAlignment = Alignment.CenterHorizontally
            ) {
                Text(
                    text = "ROOST",
                    style = TextStyle(
                        color = RoostTheme.TextMutedColors,
                        fontSize = 11.sp,
                        fontWeight = FontWeight.Bold
                    )
                )
                Spacer(modifier = GlanceModifier.width(4.dp))
                Text(
                    text = if (isActive) (if (isRunning) "● LIVE" else "⏸ PAUSED") else "TIMER",
                    style = TextStyle(
                        color = if (isRunning) RoostTheme.GreenColors else if (isPaused) RoostTheme.OrangeColors else RoostTheme.AccentColors,
                        fontSize = 10.sp,
                        fontWeight = FontWeight.Bold
                    )
                )
            }

            Spacer(modifier = GlanceModifier.height(4.dp))

            // Timer
            Text(
                text = if (isActive) elapsedText else "00:00:00",
                style = TextStyle(
                    color = RoostTheme.TextPrimaryColors,
                    fontSize = 20.sp,
                    fontWeight = FontWeight.Bold,
                    fontFamily = FontFamily.Monospace
                )
            )

            // Subject label
            Text(
                text = subject,
                maxLines = 1,
                style = TextStyle(
                    color = RoostTheme.AccentColors,
                    fontSize = 12.sp,
                    fontWeight = FontWeight.Medium
                )
            )

            Spacer(modifier = GlanceModifier.height(6.dp))

            // Actions
            if (!isActive) {
                Button(
                    text = "▶ START",
                    onClick = actionRunCallback<StartFocusActionCallback>(
                        actionParametersOf(PARAM_SUBJECT to subject)
                    ),
                    colors = ButtonDefaults.buttonColors(
                        backgroundColor = RoostTheme.AccentColors,
                        contentColor = RoostTheme.TextPrimaryColors
                    ),
                    modifier = GlanceModifier.height(34.dp).fillMaxWidth()
                )
            } else {
                Row(
                    modifier = GlanceModifier.fillMaxWidth(),
                    horizontalAlignment = Alignment.CenterHorizontally
                ) {
                    if (isRunning) {
                        Button(
                            text = "⏸",
                            onClick = actionRunCallback<PauseFocusActionCallback>(),
                            colors = ButtonDefaults.buttonColors(
                                backgroundColor = RoostTheme.ElevatedColors,
                                contentColor = RoostTheme.TextPrimaryColors
                            ),
                            modifier = GlanceModifier.height(34.dp).defaultWeight()
                        )
                    } else {
                        Button(
                            text = "▶",
                            onClick = actionRunCallback<ResumeFocusActionCallback>(),
                            colors = ButtonDefaults.buttonColors(
                                backgroundColor = RoostTheme.GreenColors,
                                contentColor = RoostTheme.TextPrimaryColors
                            ),
                            modifier = GlanceModifier.height(34.dp).defaultWeight()
                        )
                    }
                    Spacer(modifier = GlanceModifier.width(6.dp))
                    Button(
                        text = "⏹",
                        onClick = actionRunCallback<StopFocusActionCallback>(),
                        colors = ButtonDefaults.buttonColors(
                            backgroundColor = RoostTheme.DestructiveColors,
                            contentColor = RoostTheme.TextPrimaryColors
                        ),
                        modifier = GlanceModifier.height(34.dp).defaultWeight()
                    )
                }
            }
        }
    }

    @Composable
    private fun MediumFocusLayout(
        context: Context,
        isActive: Boolean,
        isRunning: Boolean,
        isPaused: Boolean,
        subject: String,
        elapsedText: String
    ) {
        val suggestedSubjects = listOf("DSA", "Math", "OS", "General")

        Column(
            modifier = GlanceModifier.fillMaxSize(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalAlignment = Alignment.Start
        ) {
            // Top Bar
            Row(
                modifier = GlanceModifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically
            ) {
                Text(
                    text = "ROOST FOCUS",
                    style = TextStyle(
                        color = RoostTheme.TextMutedColors,
                        fontSize = 11.sp,
                        fontWeight = FontWeight.Bold
                    )
                )
                Spacer(modifier = GlanceModifier.defaultWeight())
                Box(
                    modifier = GlanceModifier
                        .background(
                            if (isRunning) RoostTheme.GreenColors
                            else if (isPaused) RoostTheme.OrangeColors
                            else RoostTheme.ElevatedColors
                        )
                        .cornerRadius(10.dp)
                        .padding(horizontal = 8.dp, vertical = 2.dp)
                ) {
                    Text(
                        text = if (isRunning) "● RUNNING" else if (isPaused) "⏸ PAUSED" else "IDLE",
                        style = TextStyle(
                            color = RoostTheme.TextPrimaryColors,
                            fontSize = 10.sp,
                            fontWeight = FontWeight.Bold
                        )
                    )
                }
            }

            Spacer(modifier = GlanceModifier.height(4.dp))

            // Main Content Row
            Row(
                modifier = GlanceModifier.fillMaxWidth().defaultWeight(),
                verticalAlignment = Alignment.CenterVertically
            ) {
                Column(modifier = GlanceModifier.defaultWeight()) {
                    Text(
                        text = if (isActive) elapsedText else "00:00:00",
                        style = TextStyle(
                            color = RoostTheme.TextPrimaryColors,
                            fontSize = 26.sp,
                            fontWeight = FontWeight.Bold,
                            fontFamily = FontFamily.Monospace
                        )
                    )
                    Text(
                        text = if (isActive) "Studying: $subject" else "Subject: $subject",
                        maxLines = 1,
                        style = TextStyle(
                            color = RoostTheme.AccentColors,
                            fontSize = 12.sp,
                            fontWeight = FontWeight.Medium
                        )
                    )
                }
            }

            // Subject Selector Chips (When idle)
            if (!isActive) {
                Row(
                    modifier = GlanceModifier.fillMaxWidth().padding(vertical = 2.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    suggestedSubjects.forEach { chipSubject ->
                        val isSelected = chipSubject.equals(subject, ignoreCase = true)
                        Box(
                            modifier = GlanceModifier
                                .background(if (isSelected) RoostTheme.AccentColors else RoostTheme.ElevatedColors)
                                .cornerRadius(8.dp)
                                .padding(horizontal = 7.dp, vertical = 3.dp)
                                .clickable(
                                    actionRunCallback<SelectSubjectActionCallback>(
                                        actionParametersOf(PARAM_SUBJECT to chipSubject)
                                    )
                                )
                        ) {
                            Text(
                                text = chipSubject,
                                style = TextStyle(
                                    color = if (isSelected) RoostTheme.TextPrimaryColors else RoostTheme.TextSecondaryColors,
                                    fontSize = 10.sp,
                                    fontWeight = FontWeight.Bold
                                )
                            )
                        }
                        Spacer(modifier = GlanceModifier.width(4.dp))
                    }
                }
                Spacer(modifier = GlanceModifier.height(4.dp))
            }

            // Direct Action Buttons
            if (!isActive) {
                Button(
                    text = "▶ START STUDY",
                    onClick = actionRunCallback<StartFocusActionCallback>(
                        actionParametersOf(PARAM_SUBJECT to subject)
                    ),
                    colors = ButtonDefaults.buttonColors(
                        backgroundColor = RoostTheme.AccentColors,
                        contentColor = RoostTheme.TextPrimaryColors
                    ),
                    modifier = GlanceModifier.height(36.dp).fillMaxWidth()
                )
            } else {
                Row(
                    modifier = GlanceModifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    if (isRunning) {
                        Button(
                            text = "⏸ PAUSE",
                            onClick = actionRunCallback<PauseFocusActionCallback>(),
                            colors = ButtonDefaults.buttonColors(
                                backgroundColor = RoostTheme.ElevatedColors,
                                contentColor = RoostTheme.TextPrimaryColors
                            ),
                            modifier = GlanceModifier.height(36.dp).defaultWeight()
                        )
                    } else {
                        Button(
                            text = "▶ RESUME",
                            onClick = actionRunCallback<ResumeFocusActionCallback>(),
                            colors = ButtonDefaults.buttonColors(
                                backgroundColor = RoostTheme.GreenColors,
                                contentColor = RoostTheme.TextPrimaryColors
                            ),
                            modifier = GlanceModifier.height(36.dp).defaultWeight()
                        )
                    }
                    Spacer(modifier = GlanceModifier.width(8.dp))
                    Button(
                        text = "■ STOP",
                        onClick = actionRunCallback<StopFocusActionCallback>(),
                        colors = ButtonDefaults.buttonColors(
                            backgroundColor = RoostTheme.DestructiveColors,
                            contentColor = RoostTheme.TextPrimaryColors
                        ),
                        modifier = GlanceModifier.height(36.dp).defaultWeight()
                    )
                }
            }
        }
    }

    @Composable
    private fun SignedOutView(context: Context) {
        Column(
            modifier = GlanceModifier
                .fillMaxSize()
                .background(RoostTheme.BackgroundColors)
                .cornerRadius(22.dp)
                .padding(16.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalAlignment = Alignment.CenterHorizontally
        ) {
            Text(
                text = "ROOST",
                style = TextStyle(
                    color = RoostTheme.TextPrimaryColors,
                    fontSize = 14.sp,
                    fontWeight = FontWeight.Bold
                )
            )
            Spacer(modifier = GlanceModifier.height(4.dp))
            Text(
                text = "Sign in to access study widgets",
                style = TextStyle(
                    color = RoostTheme.TextSecondaryColors,
                    fontSize = 12.sp
                )
            )
            Spacer(modifier = GlanceModifier.height(10.dp))
            Button(
                text = "OPEN ROOST",
                onClick = actionStartActivity<MainActivity>(actionParametersOf(PARAM_ROUTE to "roost://app/timer")),
                colors = ButtonDefaults.buttonColors(
                    backgroundColor = RoostTheme.AccentColors,
                    contentColor = RoostTheme.TextPrimaryColors
                ),
                modifier = GlanceModifier.height(34.dp)
            )
        }
    }
}

// --- Action Callbacks ---
class SelectSubjectActionCallback : ActionCallback {
    override suspend fun onAction(
        context: Context,
        glanceId: GlanceId,
        parameters: ActionParameters
    ) {
        val subject = parameters[RoostFocusWidget.PARAM_SUBJECT] ?: "DSA"
        RoostWidgetStore.setSelectedSubject(context, subject)
    }
}

class StartFocusActionCallback : ActionCallback {
    override suspend fun onAction(
        context: Context,
        glanceId: GlanceId,
        parameters: ActionParameters
    ) {
        val subject = parameters[RoostFocusWidget.PARAM_SUBJECT] ?: "DSA"
        RoostWidgetStore.startSessionDirect(context, subject)
    }
}

class PauseFocusActionCallback : ActionCallback {
    override suspend fun onAction(
        context: Context,
        glanceId: GlanceId,
        parameters: ActionParameters
    ) {
        RoostWidgetStore.pauseSessionDirect(context)
    }
}

class ResumeFocusActionCallback : ActionCallback {
    override suspend fun onAction(
        context: Context,
        glanceId: GlanceId,
        parameters: ActionParameters
    ) {
        RoostWidgetStore.resumeSessionDirect(context)
    }
}

class StopFocusActionCallback : ActionCallback {
    override suspend fun onAction(
        context: Context,
        glanceId: GlanceId,
        parameters: ActionParameters
    ) {
        RoostWidgetStore.stopSessionDirect(context)
    }
}

class RoostFocusWidgetReceiver : GlanceAppWidgetReceiver() {
    override val glanceAppWidget: GlanceAppWidget = RoostFocusWidget()
}
