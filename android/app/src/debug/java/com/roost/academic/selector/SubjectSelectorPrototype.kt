package com.roost.academic.selector

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.view.View
import android.widget.RemoteViews
import com.roost.academic.R

private const val ACTION = "com.roost.academic.selector."
internal const val INDEX = "sample_index"
private fun Context.preferences() = getSharedPreferences("selector_prototype", Context.MODE_PRIVATE)
private fun target(id: Int, state: SelectorState) = Uri.parse("roost-selector://sample/$id/${state.key}")

class SubjectSelectorPrototype : AppWidgetProvider() {
    override fun onUpdate(context: Context, manager: AppWidgetManager, ids: IntArray) {
        for (id in ids) {
            val state = SelectorState.restore(context.preferences().getString(id.toString(), null))
            manager.updateAppWidget(id, build(context, id, state))
        }
    }

    override fun onAppWidgetOptionsChanged(context: Context, manager: AppWidgetManager, id: Int, options: Bundle) =
        onUpdate(context, manager, intArrayOf(id))

    override fun onDeleted(context: Context, ids: IntArray) {
        val editor = context.preferences().edit()
        ids.forEach { editor.remove(it.toString()) }
        editor.apply()
    }

    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action?.startsWith(ACTION) != true) return super.onReceive(context, intent)
        val id = intent.data?.pathSegments?.firstOrNull()?.toIntOrNull() ?: return
        val manager = AppWidgetManager.getInstance(context)
        if (id !in manager.getAppWidgetIds(ComponentName(context, javaClass))) return
        val prefs = context.preferences()
        val state = SelectorState.restore(prefs.getString(id.toString(), null))
        if (intent.data != target(id, state)) return // Ignore taps from a replaced adapter.
        val next = when (intent.action) {
            ACTION + "MODE" -> state.cycleMode()
            ACTION + "COUNT" -> state.cycleSize()
            ACTION + "PREV" -> state.pick(state.neighbor(-1))
            ACTION + "NEXT" -> state.pick(state.neighbor(1))
            ACTION + "PICK" -> state.pick(intent.getIntExtra(INDEX, -1))
            else -> return
        }
        if (next == state && intent.action != ACTION + "PICK") return
        prefs.edit().putString(id.toString(), next.key).apply()
        manager.updateAppWidget(id, build(context, id, next))
    }

    private fun build(ctx: Context, id: Int, state: SelectorState): RemoteViews {
        val views = RemoteViews(ctx.packageName, R.layout.widget_subject_selector)
        val data = target(id, state)
        fun click(name: String): PendingIntent {
            val intent = Intent(ctx, javaClass).setData(data).setAction(ACTION + name)
            // Only the collection template accepts fill-in extras from the launcher.
            val flags = when {
                name != "PICK" -> PendingIntent.FLAG_IMMUTABLE
                Build.VERSION.SDK_INT >= 31 -> PendingIntent.FLAG_MUTABLE
                else -> 0
            }
            return PendingIntent.getBroadcast(ctx, id, intent, flags)
        }
        val mode = state.mode.name.lowercase().replaceFirstChar { it.uppercase() }
        views.setTextViewText(R.id.selector_mode, ctx.getString(R.string.selector_mode, mode))
        views.setContentDescription(R.id.selector_mode, ctx.getString(R.string.selector_change_mode, mode))
        views.setOnClickPendingIntent(R.id.selector_mode, click("MODE"))
        views.setTextViewText(R.id.selector_count, if (state.count == 1) ctx.getString(R.string.selector_one)
            else ctx.getString(R.string.selector_count, state.count))
        views.setContentDescription(R.id.selector_count, ctx.getString(R.string.selector_change_count, state.count))
        views.setOnClickPendingIntent(R.id.selector_count, click("COUNT"))

        val panel = when {
            state.count == 0 -> R.id.selector_empty
            state.mode == Mode.WHEEL -> R.id.selector_wheel
            state.mode == Mode.STACK -> R.id.selector_stack
            else -> R.id.selector_list
        }
        for (view in listOf(R.id.selector_empty, R.id.selector_wheel, R.id.selector_stack, R.id.selector_list))
            views.setViewVisibility(view, if (view == panel) View.VISIBLE else View.GONE)
        if (state.count == 0) return views

        if (state.mode == Mode.WHEEL) {
            val names = state.subjects
            views.setTextViewText(R.id.selector_current, ctx.getString(R.string.selector_selected, names[state.selected]))
            fun neighbor(view: Int, delta: Int, action: String) {
                val name = names.getOrNull(state.neighbor(delta))
                views.setViewVisibility(view, if (name == null) View.INVISIBLE else View.VISIBLE)
                views.setTextViewText(view, name.orEmpty())
                views.setOnClickPendingIntent(view, click(action))
            }
            neighbor(R.id.selector_prev, -1, "PREV")
            neighbor(R.id.selector_next, 1, "NEXT")
        } else {
            views.setPendingIntentTemplate(panel, click("PICK"))
            if (Build.VERSION.SDK_INT >= 31) {
                val items = RemoteViews.RemoteCollectionItems.Builder().setHasStableIds(true)
                for (index in 0 until state.count)
                    items.addItem(index.toLong(), subjectRow(ctx, state, index))
                views.setRemoteAdapter(panel, items.build())
            } else {
                // Intent identity includes the widget and generation, not just extras.
                @Suppress("DEPRECATION")
                views.setRemoteAdapter(panel, Intent(ctx, SubjectRemoteViewsService::class.java).setData(data))
            }
            // Hints only. Neither gesture position nor the front card is a selection.
            if (state.mode == Mode.LIST) views.setScrollPosition(panel, state.scrollTarget)
            else views.setDisplayedChild(panel, state.selected)
        }
        return views
    }
}
