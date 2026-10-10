package com.roost.academic.widget

import android.content.Context
import android.content.Intent
import android.net.Uri
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.DpSize
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.glance.unit.ColorProvider
import androidx.glance.Button
import androidx.glance.ButtonDefaults
import androidx.glance.GlanceId
import androidx.glance.GlanceModifier
import androidx.glance.GlanceTheme
import androidx.glance.LocalContext
import androidx.glance.LocalSize
import androidx.glance.action.ActionParameters
import androidx.glance.action.actionParametersOf
import androidx.glance.appwidget.action.actionStartActivity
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

class RoostFocusWidget : GlanceAppWidget() {

    companion object {
        val SMALL_SQUARE = DpSize(130.dp, 120.dp)
        val MEDIUM_HORIZONTAL = DpSize(240.dp, 120.dp)
        val LARGE_RECTANGLE = DpSize(280.dp, 200.dp)

        val PARAM_SUBJECT = ActionParameters.Key<String>("param_subject")
    }

    override val sizeMode: SizeMode = SizeMode.Responsive(
        setOf(SMALL_SQUARE, MEDIUM_HORIZONTAL, LARGE_RECTANGLE)
    )

    override suspend fun provideGlance(context: Context, id: GlanceId) {
        if (RoostWidgetStore.isSessionRunning(context)) {
            RoostWidgetStore.scheduleNextMinuteUpdate(context)
        }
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

        val snapshot = RoostWidgetStore.getFocusWidgetSnapshot(context)
        if (!snapshot.isAuthenticated) {
            SignedOutView()
            return
        }

        val isCompact = size.width < 220.dp

        Box(
            modifier = GlanceModifier
                .fillMaxSize()
                .background(RoostTheme.BackgroundColors)
                .cornerRadius(16.dp)
                .padding(if (isCompact) 10.dp else 14.dp)
                .clickable(actionStartActivity(Intent(Intent.ACTION_VIEW, Uri.parse("roost://app/timer")))),
            contentAlignment = Alignment.Center
        ) {
            if (isCompact) {
                CompactFocusLayout(snapshot)
            } else {
                MediumFocusLayout(snapshot)
            }
        }
    }

    @Composable
    private fun CompactFocusLayout(snapshot: FocusWidgetSnapshot) {
        val isStopping = snapshot.isStopping
        val isActive = snapshot.isActive
        val isRunning = snapshot.isRunning
        val isPaused = snapshot.isPaused
        val subject = snapshot.displaySubject
        val elapsedHuman = RoostWidgetStore.formatHumanDuration(snapshot.elapsedFocusSec)
        val todayHuman = RoostWidgetStore.formatHumanDuration(snapshot.todayFocusSec + (if (isRunning) snapshot.elapsedFocusSec else 0L))
        val suggestedSubjects = snapshot.suggestedSubjects.take(4)
        val selectedSubject = if (isActive || isStopping) {
            subject
        } else {
            val stored = snapshot.subject
            if (stored.isNotBlank() && stored != "—" && !stored.equals("Study Session", ignoreCase = true)) {
                stored
            } else {
                suggestedSubjects.firstOrNull() ?: ""
            }
        }
        val statusColor = if (isStopping) RoostTheme.DestructiveColors else RoostTheme.getStatusColor(if (snapshot.inFlightSubject != null) "studying" else snapshot.status)

        Column(
            modifier = GlanceModifier.fillMaxSize(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalAlignment = Alignment.CenterHorizontally
        ) {
            // Header with status indicator & refresh button
            Row(
                modifier = GlanceModifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalAlignment = Alignment.CenterHorizontally
            ) {
                Box(
                    modifier = GlanceModifier
                        .background(statusColor)
                        .cornerRadius(4.dp)
                        .padding(horizontal = 5.dp, vertical = 1.dp)
                ) {
                    Text(
                        text = if (isStopping) "SAVING..." else if (isRunning) "STUDYING" else if (isPaused) "PAUSED" else "ROOST",
                        style = TextStyle(
                            color = RoostTheme.TextPrimaryColors,
                            fontSize = 9.sp,
                            fontWeight = FontWeight.Bold
                        )
                    )
                }

                Spacer(modifier = GlanceModifier.defaultWeight())

                // Compact manual refresh button
                Box(
                    modifier = GlanceModifier
                        .padding(2.dp)
                        .clickable(actionRunCallback<RefreshFocusActionCallback>())
                ) {
                    Text(
                        text = "↻",
                        style = TextStyle(
                            color = RoostTheme.TextSecondaryColors,
                            fontSize = 12.sp,
                            fontWeight = FontWeight.Bold
                        )
                    )
                }
            }

            Spacer(modifier = GlanceModifier.height(3.dp))

            // Timer (Minutes only)
            Text(
                text = if (isStopping) "Saving…" else if (isActive) elapsedHuman else todayHuman,
                style = TextStyle(
                    color = RoostTheme.TextPrimaryColors,
                    fontSize = if (isActive || isStopping) 19.sp else 20.sp,
                    fontWeight = FontWeight.Bold,
                    fontFamily = FontFamily.Monospace
                )
            )

            // Subject / Today Label
            Text(
                text = if (isActive || isStopping) subject else (selectedSubject.ifEmpty { "Today's Focus" }),
                maxLines = 1,
                style = TextStyle(
                    color = if (isActive || isStopping) RoostTheme.AccentColors else RoostTheme.TextSecondaryColors,
                    fontSize = 11.sp,
                    fontWeight = FontWeight.Medium
                )
            )

            Spacer(modifier = GlanceModifier.height(5.dp))

            // Action Buttons
            if (isStopping) {
                Box(
                    modifier = GlanceModifier
                        .background(RoostTheme.ElevatedColors)
                        .cornerRadius(8.dp)
                        .padding(horizontal = 8.dp, vertical = 6.dp)
                        .fillMaxWidth(),
                    contentAlignment = Alignment.Center
                ) {
                    Text(
                        text = "■ SAVING...",
                        style = TextStyle(
                            color = RoostTheme.TextSecondaryColors,
                            fontSize = 11.sp,
                            fontWeight = FontWeight.Bold
                        )
                    )
                }
            } else if (!isActive) {
                val chipSubject = if (selectedSubject.isNotBlank()) selectedSubject else "DSA"
                Box(
                    modifier = GlanceModifier
                        .background(RoostTheme.AccentColors)
                        .cornerRadius(8.dp)
                        .padding(horizontal = 8.dp, vertical = 6.dp)
                        .clickable(
                            actionRunCallback<StartFocusActionCallback>(
                                actionParametersOf(PARAM_SUBJECT to chipSubject)
                            )
                        )
                        .fillMaxWidth(),
                    contentAlignment = Alignment.Center
                ) {
                    Text(
                        text = "▶ $chipSubject",
                        maxLines = 1,
                        style = TextStyle(
                            color = ColorProvider(Color.White),
                            fontSize = 12.sp,
                            fontWeight = FontWeight.Bold
                        )
                    )
                }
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
                            modifier = GlanceModifier.height(32.dp).defaultWeight()
                        )
                    } else {
                        Button(
                            text = "▶",
                            onClick = actionRunCallback<ResumeFocusActionCallback>(),
                            colors = ButtonDefaults.buttonColors(
                                backgroundColor = RoostTheme.StudyingColors,
                                contentColor = RoostTheme.TextPrimaryColors
                            ),
                            modifier = GlanceModifier.height(32.dp).defaultWeight()
                        )
                    }
                    Spacer(modifier = GlanceModifier.width(4.dp))
                    Button(
                        text = "⏹",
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

    @Composable
    private fun MediumFocusLayout(snapshot: FocusWidgetSnapshot) {
        val isStopping = snapshot.isStopping
        val isActive = snapshot.isActive
        val isRunning = snapshot.isRunning
        val isPaused = snapshot.isPaused
        val subject = snapshot.displaySubject
        val elapsedHuman = RoostWidgetStore.formatHumanDuration(snapshot.elapsedFocusSec)
        val todayHuman = RoostWidgetStore.formatHumanDuration(snapshot.todayFocusSec + (if (isRunning) snapshot.elapsedFocusSec else 0L))
        val suggestedSubjects = snapshot.suggestedSubjects.take(4)
        val selectedSubject = if (isActive || isStopping) {
            subject
        } else {
            val stored = snapshot.subject
            if (stored.isNotBlank() && stored != "—" && !stored.equals("Study Session", ignoreCase = true)) {
                stored
            } else {
                suggestedSubjects.firstOrNull() ?: ""
            }
        }
        val statusColor = if (isStopping) RoostTheme.DestructiveColors else RoostTheme.getStatusColor(if (snapshot.inFlightSubject != null) "studying" else snapshot.status)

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
                Box(
                    modifier = GlanceModifier
                        .background(statusColor)
                        .cornerRadius(6.dp)
                        .padding(horizontal = 6.dp, vertical = 2.dp)
                ) {
                    Text(
                        text = if (isStopping) "■ SAVING..." else if (isRunning) "● STUDYING" else if (isPaused) "⏸ PAUSED" else "ROOST FOCUS",
                        style = TextStyle(
                            color = RoostTheme.TextPrimaryColors,
                            fontSize = 10.sp,
                            fontWeight = FontWeight.Bold
                        )
                    )
                }

                Spacer(modifier = GlanceModifier.defaultWeight())

                Box(
                    modifier = GlanceModifier
                        .background(RoostTheme.ElevatedColors)
                        .cornerRadius(6.dp)
                        .padding(horizontal = 6.dp, vertical = 2.dp)
                ) {
                    Text(
                        text = "Today: $todayHuman",
                        style = TextStyle(
                            color = RoostTheme.TextSecondaryColors,
                            fontSize = 10.sp,
                            fontWeight = FontWeight.Medium
                        )
                    )
                }

                Spacer(modifier = GlanceModifier.width(6.dp))

                // Compact manual refresh button
                Box(
                    modifier = GlanceModifier
                        .padding(2.dp)
                        .clickable(actionRunCallback<RefreshFocusActionCallback>())
                ) {
                    Text(
                        text = "↻",
                        style = TextStyle(
                            color = RoostTheme.TextSecondaryColors,
                            fontSize = 13.sp,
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
                        text = if (isStopping) "Saving…" else if (isActive) elapsedHuman else "Ready to focus?",
                        style = TextStyle(
                            color = RoostTheme.TextPrimaryColors,
                            fontSize = if (isActive || isStopping) 24.sp else 18.sp,
                            fontWeight = FontWeight.Bold,
                            fontFamily = if (isActive || isStopping) FontFamily.Monospace else FontFamily.SansSerif
                        )
                    )
                    Text(
                        text = if (isActive || isStopping) subject else "Tap a subject to start focus:",
                        maxLines = 1,
                        style = TextStyle(
                            color = if (isActive || isStopping) RoostTheme.AccentColors else RoostTheme.TextMutedColors,
                            fontSize = 11.sp,
                            fontWeight = FontWeight.Medium
                        )
                    )
                }
            }

            // Action Row
            if (isStopping) {
                Row(
                    modifier = GlanceModifier.fillMaxWidth().padding(top = 2.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Box(
                        modifier = GlanceModifier
                            .background(RoostTheme.ElevatedColors)
                            .cornerRadius(8.dp)
                            .padding(horizontal = 12.dp, vertical = 8.dp)
                            .fillMaxWidth(),
                        contentAlignment = Alignment.Center
                    ) {
                        Text(
                            text = "■ SAVING SESSION...",
                            style = TextStyle(
                                color = RoostTheme.TextSecondaryColors,
                                fontSize = 12.sp,
                                fontWeight = FontWeight.Bold
                            )
                        )
                    }
                }
            } else if (!isActive) {
                Row(
                    modifier = GlanceModifier.fillMaxWidth().padding(top = 2.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    val displayChips = suggestedSubjects.take(2)
                    displayChips.forEach { chipSubject ->
                        val chipLabel = if (chipSubject.length > 11) chipSubject.take(10) + "…" else chipSubject
                        Box(
                            modifier = GlanceModifier
                                .background(RoostTheme.ElevatedColors)
                                .cornerRadius(8.dp)
                                .padding(horizontal = 8.dp, vertical = 6.dp)
                                .clickable(
                                    actionRunCallback<StartFocusActionCallback>(
                                        actionParametersOf(PARAM_SUBJECT to chipSubject)
                                    )
                                )
                                .defaultWeight(),
                            contentAlignment = Alignment.Center
                        ) {
                            Text(
                                text = "▶ $chipLabel",
                                maxLines = 1,
                                style = TextStyle(
                                    color = RoostTheme.TextPrimaryColors,
                                    fontSize = 12.sp,
                                    fontWeight = FontWeight.Bold
                                )
                            )
                        }
                        Spacer(modifier = GlanceModifier.width(6.dp))
                    }
                    Box(
                        modifier = GlanceModifier
                            .background(RoostTheme.AccentColors)
                            .cornerRadius(8.dp)
                            .padding(horizontal = 8.dp, vertical = 6.dp)
                            .clickable(actionStartActivity(Intent(Intent.ACTION_VIEW, Uri.parse("roost://app/timer"))))
                            .width(64.dp),
                        contentAlignment = Alignment.Center
                    ) {
                        Text(
                            text = "+ More",
                            maxLines = 1,
                            style = TextStyle(
                                color = ColorProvider(Color.White),
                                fontSize = 12.sp,
                                fontWeight = FontWeight.Bold
                            )
                        )
                    }
                }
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
                            modifier = GlanceModifier.height(34.dp).defaultWeight()
                        )
                    } else {
                        Button(
                            text = "▶ RESUME",
                            onClick = actionRunCallback<ResumeFocusActionCallback>(),
                            colors = ButtonDefaults.buttonColors(
                                backgroundColor = RoostTheme.StudyingColors,
                                contentColor = RoostTheme.TextPrimaryColors
                            ),
                            modifier = GlanceModifier.height(34.dp).defaultWeight()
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
                        modifier = GlanceModifier.height(34.dp).defaultWeight()
                    )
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
                text = "ROOST",
                style = TextStyle(
                    color = RoostTheme.TextPrimaryColors,
                    fontSize = 14.sp,
                    fontWeight = FontWeight.Bold
                )
            )
            Spacer(modifier = GlanceModifier.height(2.dp))
            Text(
                text = "Sign in to access widgets",
                style = TextStyle(
                    color = RoostTheme.TextSecondaryColors,
                    fontSize = 11.sp
                )
            )
            Spacer(modifier = GlanceModifier.height(8.dp))
            Button(
                text = "OPEN ROOST",
                onClick = actionStartActivity(Intent(Intent.ACTION_VIEW, Uri.parse("roost://app/timer"))),
                colors = ButtonDefaults.buttonColors(
                    backgroundColor = RoostTheme.AccentColors,
                    contentColor = RoostTheme.TextPrimaryColors
                ),
                modifier = GlanceModifier.height(32.dp)
            )
        }
    }
}

// --- Action Callbacks ---
class RefreshFocusActionCallback : ActionCallback {
    override suspend fun onAction(
        context: Context,
        glanceId: GlanceId,
        parameters: ActionParameters
    ) {
        try {
            RoostFocusWidget().update(context, glanceId)
        } catch (e: Exception) {}
    }
}

class SelectSubjectActionCallback : ActionCallback {
    override suspend fun onAction(
        context: Context,
        glanceId: GlanceId,
        parameters: ActionParameters
    ) {
        val subject = parameters[RoostFocusWidget.PARAM_SUBJECT] ?: return
        RoostWidgetStore.setSelectedSubject(context, subject)
        try {
            RoostFocusWidget().update(context, glanceId)
        } catch (e: Exception) {}
    }
}

class StartFocusActionCallback : ActionCallback {
    override suspend fun onAction(
        context: Context,
        glanceId: GlanceId,
        parameters: ActionParameters
    ) {
        val subject = parameters[RoostFocusWidget.PARAM_SUBJECT]
        if (subject.isNullOrBlank() || subject == "—" || subject.equals("Study Session", ignoreCase = true)) {
            return
        }
        if (!RoostWidgetStore.tryAcquireActionLock(WidgetActionState.STARTING)) {
            return
        }

        RoostWidgetStore.setInFlightStartingSubject(subject)
        try {
            if (RoostWidgetStore.isSessionActive(context)) return

            try {
                RoostFocusWidget().update(context, glanceId)
            } catch (e: Exception) {}

            val started = RoostWidgetStore.startSessionDirect(context, subject)
            if (started) {
                try {
                    RoostFocusWidget().update(context, glanceId)
                } catch (e: Exception) {}
            }
        } finally {
            RoostWidgetStore.setInFlightStartingSubject(null)
            RoostWidgetStore.releaseActionLock(WidgetActionState.STARTING)
            try {
                RoostFocusWidget().update(context, glanceId)
            } catch (e: Exception) {}
        }
    }
}

class PauseFocusActionCallback : ActionCallback {
    override suspend fun onAction(
        context: Context,
        glanceId: GlanceId,
        parameters: ActionParameters
    ) {
        if (!RoostWidgetStore.tryAcquireActionLock(WidgetActionState.PAUSED)) {
            return
        }
        try {
            RoostWidgetStore.pauseSessionDirect(context)
            try {
                RoostFocusWidget().update(context, glanceId)
            } catch (e: Exception) {}
        } finally {
            RoostWidgetStore.releaseActionLock(WidgetActionState.PAUSED)
        }
    }
}

class ResumeFocusActionCallback : ActionCallback {
    override suspend fun onAction(
        context: Context,
        glanceId: GlanceId,
        parameters: ActionParameters
    ) {
        if (!RoostWidgetStore.tryAcquireActionLock(WidgetActionState.STUDYING)) {
            return
        }
        try {
            RoostWidgetStore.resumeSessionDirect(context)
            try {
                RoostFocusWidget().update(context, glanceId)
            } catch (e: Exception) {}
        } finally {
            RoostWidgetStore.releaseActionLock(WidgetActionState.STUDYING)
        }
    }
}

class StopFocusActionCallback : ActionCallback {
    override suspend fun onAction(
        context: Context,
        glanceId: GlanceId,
        parameters: ActionParameters
    ) {
        if (!RoostWidgetStore.tryAcquireActionLock(WidgetActionState.STOPPING)) {
            return
        }
        try {
            if (!RoostWidgetStore.isSessionActive(context)) {
                return
            }

            // 1. Immediately update tapped widget with "SAVING..." state
            try {
                RoostFocusWidget().update(context, glanceId)
            } catch (e: Exception) {}

            // 2. Finalize canonical stop transition in SharedPreferences
            RoostWidgetStore.stopSessionDirect(context)

            // 3. Redraw tapped widget to IDLE
            try {
                RoostFocusWidget().update(context, glanceId)
            } catch (e: Exception) {}
        } finally {
            RoostWidgetStore.releaseActionLock(WidgetActionState.STOPPING)
            try {
                RoostFocusWidget().update(context, glanceId)
            } catch (e: Exception) {}
        }
    }
}

class RoostFocusWidgetReceiver : GlanceAppWidgetReceiver() {
    override val glanceAppWidget: GlanceAppWidget = RoostFocusWidget()
}
