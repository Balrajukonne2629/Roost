package com.roost.academic.widget

import android.content.Context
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
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

class RoostBreakdownWidget : GlanceAppWidget() {

    companion object {
        val MEDIUM_RECTANGLE = DpSize(260.dp, 140.dp)
        val LARGE_RECTANGLE = DpSize(280.dp, 220.dp)

        val PARAM_ROUTE = ActionParameters.Key<String>("route")
    }

    override val sizeMode: SizeMode = SizeMode.Responsive(
        setOf(MEDIUM_RECTANGLE, LARGE_RECTANGLE)
    )

    override suspend fun provideGlance(context: Context, id: GlanceId) {
        provideContent {
            GlanceTheme {
                BreakdownWidgetContent()
            }
        }
    }

    @Composable
    private fun BreakdownWidgetContent() {
        val context = LocalContext.current
        val size = LocalSize.current

        val isAuth = RoostWidgetStore.isAuthenticated(context)
        if (!isAuth) {
            SignedOutView()
            return
        }

        // Live in-flight focus seconds added to today's logged totals
        val inFlightSec = if (RoostWidgetStore.isSessionRunning(context)) {
            RoostWidgetStore.getElapsedFocusSeconds(context)
        } else {
            0L
        }
        val loggedTodaySec = RoostWidgetStore.getTodayFocusSeconds(context)
        val totalTodaySec = loggedTodaySec + inFlightSec

        val formattedToday = RoostWidgetStore.formatHumanDuration(totalTodaySec)
        val breakdownList = RoostWidgetStore.getTodayBreakdown(context)
        val totalSessions = breakdownList.sumOf { it.sessionCount }

        Box(
            modifier = GlanceModifier
                .fillMaxSize()
                .background(RoostTheme.BackgroundColors)
                .cornerRadius(22.dp)
                .padding(14.dp)
                .clickable(actionStartActivity<MainActivity>(actionParametersOf(PARAM_ROUTE to "roost://app/analytics"))),
            contentAlignment = Alignment.TopStart
        ) {
            Column(modifier = GlanceModifier.fillMaxSize()) {
                // Header
                Row(
                    modifier = GlanceModifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Text(
                        text = "TODAY'S BREAKDOWN",
                        style = TextStyle(
                            color = RoostTheme.TextMutedColors,
                            fontSize = 11.sp,
                            fontWeight = FontWeight.Bold
                        )
                    )
                    Spacer(modifier = GlanceModifier.defaultWeight())
                    Box(
                        modifier = GlanceModifier
                            .background(RoostTheme.ElevatedColors)
                            .cornerRadius(8.dp)
                            .padding(horizontal = 6.dp, vertical = 2.dp)
                    ) {
                        Text(
                            text = if (totalSessions > 0) "$totalSessions Sessions" else "0 Sessions",
                            style = TextStyle(
                                color = RoostTheme.TextSecondaryColors,
                                fontSize = 10.sp,
                                fontWeight = FontWeight.Medium
                            )
                        )
                    }
                }

                Spacer(modifier = GlanceModifier.height(4.dp))

                // Total Study Time Hero
                Row(
                    modifier = GlanceModifier.fillMaxWidth(),
                    verticalAlignment = Alignment.Bottom
                ) {
                    Text(
                        text = formattedToday,
                        style = TextStyle(
                            color = RoostTheme.TextPrimaryColors,
                            fontSize = 24.sp,
                            fontWeight = FontWeight.Bold,
                            fontFamily = FontFamily.Monospace
                        )
                    )
                    Spacer(modifier = GlanceModifier.width(6.dp))
                    Text(
                        text = "Total Focus",
                        style = TextStyle(
                            color = RoostTheme.AccentColors,
                            fontSize = 12.sp,
                            fontWeight = FontWeight.Medium
                        )
                    )
                }

                Spacer(modifier = GlanceModifier.height(6.dp))

                // Breakdown Items List
                if (breakdownList.isEmpty()) {
                    Box(
                        modifier = GlanceModifier
                            .fillMaxWidth()
                            .defaultWeight()
                            .background(RoostTheme.ElevatedColors)
                            .cornerRadius(10.dp)
                            .padding(8.dp),
                        contentAlignment = Alignment.Center
                    ) {
                        Text(
                            text = "No study sessions recorded today",
                            style = TextStyle(
                                color = RoostTheme.TextSecondaryColors,
                                fontSize = 11.sp
                            )
                        )
                    }
                } else {
                    val maxItems = if (size.height > 180.dp) 4 else 3
                    val displayItems = breakdownList.take(maxItems)

                    Column(modifier = GlanceModifier.fillMaxWidth().defaultWeight()) {
                        displayItems.forEach { item ->
                            val itemDuration = RoostWidgetStore.formatHumanDuration(item.totalFocusSeconds)
                            val percentText = if (item.percent > 0) " (${item.percent}%)" else ""

                            Row(
                                modifier = GlanceModifier
                                    .fillMaxWidth()
                                    .padding(vertical = 2.dp),
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                // Subject Name with bullet
                                Text(
                                    text = "● ${item.name}",
                                    maxLines = 1,
                                    style = TextStyle(
                                        color = RoostTheme.TextPrimaryColors,
                                        fontSize = 12.sp,
                                        fontWeight = FontWeight.Medium
                                    ),
                                    modifier = GlanceModifier.defaultWeight()
                                )

                                Spacer(modifier = GlanceModifier.width(6.dp))

                                // Duration & Percentage
                                Text(
                                    text = "$itemDuration$percentText",
                                    style = TextStyle(
                                        color = RoostTheme.AccentColors,
                                        fontSize = 11.sp,
                                        fontWeight = FontWeight.Medium,
                                        fontFamily = FontFamily.Monospace
                                    )
                                )
                            }
                        }
                    }
                }

                Spacer(modifier = GlanceModifier.height(6.dp))

                // Bottom Action Button
                Button(
                    text = "▶ START FOCUS SESSION",
                    onClick = actionStartActivity<MainActivity>(actionParametersOf(PARAM_ROUTE to "roost://app/timer")),
                    colors = ButtonDefaults.buttonColors(
                        backgroundColor = RoostTheme.AccentColors,
                        contentColor = RoostTheme.TextPrimaryColors
                    ),
                    modifier = GlanceModifier.height(34.dp).fillMaxWidth()
                )
            }
        }
    }

    @Composable
    private fun SignedOutView() {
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
                text = "ROOST BREAKDOWN",
                style = TextStyle(
                    color = RoostTheme.TextPrimaryColors,
                    fontSize = 14.sp,
                    fontWeight = FontWeight.Bold
                )
            )
            Spacer(modifier = GlanceModifier.height(4.dp))
            Text(
                text = "Sign in to view today's breakdown",
                style = TextStyle(
                    color = RoostTheme.TextSecondaryColors,
                    fontSize = 12.sp
                )
            )
            Spacer(modifier = GlanceModifier.height(10.dp))
            Button(
                text = "OPEN ROOST",
                onClick = actionStartActivity<MainActivity>(actionParametersOf(PARAM_ROUTE to "roost://app/analytics")),
                colors = ButtonDefaults.buttonColors(
                    backgroundColor = RoostTheme.AccentColors,
                    contentColor = RoostTheme.TextPrimaryColors
                ),
                modifier = GlanceModifier.height(34.dp)
            )
        }
    }
}

class RoostBreakdownWidgetReceiver : GlanceAppWidgetReceiver() {
    override val glanceAppWidget: GlanceAppWidget = RoostBreakdownWidget()
}
