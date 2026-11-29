package com.roost.academic.widget

import android.content.Context
import android.content.Intent
import android.net.Uri
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.DpSize
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.glance.Button
import androidx.glance.ButtonDefaults
import androidx.glance.GlanceId
import androidx.glance.GlanceModifier
import androidx.glance.GlanceTheme
import androidx.glance.LocalContext
import androidx.glance.LocalSize
import androidx.glance.action.ActionParameters
import androidx.glance.action.actionParametersOf
import androidx.glance.action.clickable
import androidx.glance.appwidget.GlanceAppWidget
import androidx.glance.appwidget.GlanceAppWidgetReceiver
import androidx.glance.appwidget.SizeMode
import androidx.glance.appwidget.action.ActionCallback
import androidx.glance.appwidget.action.actionRunCallback
import androidx.glance.appwidget.action.actionStartActivity
import androidx.glance.appwidget.cornerRadius
import androidx.glance.appwidget.lazy.LazyColumn
import androidx.glance.appwidget.lazy.items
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
import androidx.glance.unit.ColorProvider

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
                .padding(if (isCompact) 10.dp else 12.dp)
                .clickable(actionStartActivity(Intent(Intent.ACTION_VIEW, Uri.parse("roost://app/timer")))),
            contentAlignment = Alignment.Center
        ) {
            if (snapshot.isActive || snapshot.isStopping) {
                ActiveFocusLayout(snapshot = snapshot, isCompact = isCompact)
            } else {
                IdleFocusLayout(snapshot = snapshot, isCompact = isCompact)
            }
        }
    }

    @Composable
    private fun IdleFocusLayout(snapshot: FocusWidgetSnapshot, isCompact: Boolean) {
        val suggestedSubjects = snapshot.suggestedSubjects
        val storedSubject = snapshot.subject
        val selectedSubject = if (storedSubject.isNotBlank() && storedSubject != "—" && !storedSubject.equals("Study Session", ignoreCase = true)) {
            storedSubject
        } else {
            suggestedSubjects.firstOrNull() ?: "DSA"
        }
        val todayHuman = RoostWidgetStore.formatHumanDuration(snapshot.todayFocusSec)

        Column(
            modifier = GlanceModifier.fillMaxSize(),
            verticalAlignment = Alignment.Top,
            horizontalAlignment = Alignment.Start
        ) {
            // Header: Status / Brand Badge + Today's Focus Summary + Manual Refresh
            Row(
                modifier = GlanceModifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically
            ) {
                Box(
                    modifier = GlanceModifier
                        .background(RoostTheme.ElevatedColors)
                        .cornerRadius(6.dp)
                        .padding(horizontal = 6.dp, vertical = 2.dp)
                ) {
                    Text(
                        text = if (isCompact) "ROOST" else "ROOST FOCUS",
                        style = TextStyle(
                            color = RoostTheme.TextPrimaryColors,
                            fontSize = 10.sp,
                            fontWeight = FontWeight.Bold
                        )
                    )
                }

                Spacer(modifier = GlanceModifier.defaultWeight())

                Text(
                    text = if (isCompact) todayHuman else "Today's Focus: $todayHuman",
                    maxLines = 1,
                    style = TextStyle(
                        color = RoostTheme.TextSecondaryColors,
                        fontSize = 10.sp,
                        fontWeight = FontWeight.Medium
                    )
                )

                Spacer(modifier = GlanceModifier.width(6.dp))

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

            Spacer(modifier = GlanceModifier.height(6.dp))

            // Body: Vertically Navigable List of Saved Subject Abbreviations + Prominent Play Button
            Row(
                modifier = GlanceModifier.fillMaxWidth().defaultWeight(),
                verticalAlignment = Alignment.CenterVertically
            ) {
                if (suggestedSubjects.isEmpty()) {
                    Column(
                        modifier = GlanceModifier.defaultWeight().fillMaxHeight(),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalAlignment = Alignment.CenterHorizontally
                    ) {
                        Text(
                            text = "No saved subjects",
                            style = TextStyle(
                                color = RoostTheme.TextSecondaryColors,
                                fontSize = 11.sp,
                                fontWeight = FontWeight.Medium
                            )
                        )
                        Spacer(modifier = GlanceModifier.height(4.dp))
                        Box(
                            modifier = GlanceModifier
                                .background(RoostTheme.ElevatedColors)
                                .cornerRadius(6.dp)
                                .padding(horizontal = 8.dp, vertical = 4.dp)
                                .clickable(actionStartActivity(Intent(Intent.ACTION_VIEW, Uri.parse("roost://app/timer"))))
                        ) {
                            Text(
                                text = "+ Add in Roost",
                                style = TextStyle(
                                    color = RoostTheme.AccentColors,
                                    fontSize = 10.sp,
                                    fontWeight = FontWeight.Bold
                                )
                            )
                        }
                    }
                } else {
                    LazyColumn(
                        modifier = GlanceModifier.defaultWeight().fillMaxHeight(),
                        horizontalAlignment = Alignment.Start
                    ) {
                        items(suggestedSubjects) { subject ->
                            val isSelected = subject.equals(selectedSubject, ignoreCase = true)
                            val abbrev = RoostWidgetStore.formatSubjectAbbreviation(subject)
                            Box(
                                modifier = GlanceModifier
                                    .fillMaxWidth()
                                    .padding(vertical = 2.dp)
                                    .cornerRadius(8.dp)
                                    .background(if (isSelected) RoostTheme.AccentColors else RoostTheme.ElevatedColors)
                                    .padding(horizontal = 8.dp, vertical = 5.dp)
                                    .clickable(
                                        actionRunCallback<SelectSubjectActionCallback>(
                                            actionParametersOf(PARAM_SUBJECT to subject)
                                        )
                                    ),
                                contentAlignment = Alignment.CenterStart
                            ) {
                                Row(
                                    verticalAlignment = Alignment.CenterVertically
                                ) {
                                    if (isSelected) {
                                        Text(
                                            text = "● ",
                                            style = TextStyle(
                                                color = ColorProvider(Color.White),
                                                fontSize = 10.sp,
                                                fontWeight = FontWeight.Bold
                                            )
                                        )
                                    }
                                    Text(
                                        text = abbrev,
                                        maxLines = 1,
                                        style = TextStyle(
                                            color = if (isSelected) ColorProvider(Color.White) else RoostTheme.TextPrimaryColors,
                                            fontSize = if (isCompact) 11.sp else 12.sp,
                                            fontWeight = if (isSelected) FontWeight.Bold else FontWeight.Medium
                                        )
                                    )
                                }
                            }
                        }
                    }
                }

                Spacer(modifier = GlanceModifier.width(if (isCompact) 8.dp else 12.dp))

                // Prominent Circular Play Button
                val playSubject = if (selectedSubject.isNotBlank()) selectedSubject else "DSA"
                Box(
                    modifier = GlanceModifier
                        .size(if (isCompact) 44.dp else 52.dp)
                        .cornerRadius(if (isCompact) 22.dp else 26.dp)
                        .background(RoostTheme.AccentColors)
                        .clickable(
                            actionRunCallback<StartFocusActionCallback>(
                                actionParametersOf(PARAM_SUBJECT to playSubject)
                            )
                        ),
                    contentAlignment = Alignment.Center
                ) {
                    Text(
                        text = "▶",
                        style = TextStyle(
                            color = ColorProvider(Color.White),
                            fontSize = if (isCompact) 18.sp else 22.sp,
                            fontWeight = FontWeight.Bold
                        )
                    )
                }
            }
        }
    }

    @Composable
    private fun ActiveFocusLayout(snapshot: FocusWidgetSnapshot, isCompact: Boolean) {
        val isStopping = snapshot.isStopping
        val isRunning = snapshot.isRunning
        val isPaused = snapshot.isPaused
        val subject = snapshot.displaySubject
        val subjectAbbrev = RoostWidgetStore.formatSubjectAbbreviation(subject)
        val elapsedHuman = RoostWidgetStore.formatHumanDuration(snapshot.elapsedFocusSec)
        val statusColor = if (isStopping) RoostTheme.DestructiveColors else RoostTheme.getStatusColor(if (snapshot.inFlightSubject != null) "studying" else snapshot.status)

        Column(
            modifier = GlanceModifier.fillMaxSize(),
            verticalAlignment = Alignment.Top,
            horizontalAlignment = Alignment.CenterHorizontally
        ) {
            // Top Bar: Status Badge + Active Subject Label Prominently at Top + Refresh Button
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
                        text = if (isStopping) "■ SAVING..." else if (isRunning) "● STUDYING" else "⏸ PAUSED",
                        style = TextStyle(
                            color = RoostTheme.TextPrimaryColors,
                            fontSize = 9.sp,
                            fontWeight = FontWeight.Bold
                        )
                    )
                }

                Spacer(modifier = GlanceModifier.defaultWeight())

                Box(
                    modifier = GlanceModifier
                        .background(RoostTheme.ElevatedColors)
                        .cornerRadius(6.dp)
                        .padding(horizontal = 8.dp, vertical = 2.dp)
                ) {
                    Text(
                        text = subjectAbbrev,
                        maxLines = 1,
                        style = TextStyle(
                            color = RoostTheme.AccentColors,
                            fontSize = if (isCompact) 11.sp else 12.sp,
                            fontWeight = FontWeight.Bold
                        )
                    )
                }

                Spacer(modifier = GlanceModifier.width(6.dp))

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

            Spacer(modifier = GlanceModifier.height(4.dp))

            // Center: Large Elapsed Timer (Hours and whole minutes only, no seconds)
            Column(
                modifier = GlanceModifier.fillMaxWidth().defaultWeight(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalAlignment = Alignment.CenterHorizontally
            ) {
                Text(
                    text = if (isStopping) "Saving…" else elapsedHuman,
                    style = TextStyle(
                        color = RoostTheme.TextPrimaryColors,
                        fontSize = if (isCompact) 24.sp else 30.sp,
                        fontWeight = FontWeight.Bold,
                        fontFamily = FontFamily.Monospace
                    )
                )
                if (isPaused && !isStopping) {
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
            }

            // Bottom Controls
            if (isStopping) {
                Box(
                    modifier = GlanceModifier
                        .background(RoostTheme.ElevatedColors)
                        .cornerRadius(8.dp)
                        .padding(horizontal = 12.dp, vertical = 6.dp)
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
            } else {
                Row(
                    modifier = GlanceModifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalAlignment = Alignment.CenterHorizontally
                ) {
                    // Left Control: Stop Button (Circular control with square stop icon)
                    Box(
                        modifier = GlanceModifier
                            .size(if (isCompact) 40.dp else 46.dp)
                            .cornerRadius(if (isCompact) 20.dp else 23.dp)
                            .background(RoostTheme.DestructiveColors)
                            .clickable(actionRunCallback<StopFocusActionCallback>()),
                        contentAlignment = Alignment.Center
                    ) {
                        Text(
                            text = "■",
                            style = TextStyle(
                                color = ColorProvider(Color.White),
                                fontSize = if (isCompact) 14.sp else 16.sp,
                                fontWeight = FontWeight.Bold
                            )
                        )
                    }

                    Spacer(modifier = GlanceModifier.width(if (isCompact) 16.dp else 24.dp))

                    // Right Control: Pause while running, Resume while paused (Circular control)
                    Box(
                        modifier = GlanceModifier
                            .size(if (isCompact) 40.dp else 46.dp)
                            .cornerRadius(if (isCompact) 20.dp else 23.dp)
                            .background(if (isRunning) RoostTheme.ElevatedColors else RoostTheme.StudyingColors)
                            .clickable(
                                if (isRunning) actionRunCallback<PauseFocusActionCallback>()
                                else actionRunCallback<ResumeFocusActionCallback>()
                            ),
                        contentAlignment = Alignment.Center
                    ) {
                        Text(
                            text = if (isRunning) "⏸" else "▶",
                            style = TextStyle(
                                color = if (isRunning) RoostTheme.TextPrimaryColors else ColorProvider(Color.White),
                                fontSize = if (isCompact) 14.sp else 16.sp,
                                fontWeight = FontWeight.Bold
                            )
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
