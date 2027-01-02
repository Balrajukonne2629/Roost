package com.roost.academic.selector

import android.content.Context
import android.content.Intent
import android.view.View
import android.widget.RemoteViews
import android.widget.RemoteViewsService
import com.roost.academic.R

internal fun subjectRow(ctx: Context, state: SelectorState, index: Int): RemoteViews {
    val layout = if (state.mode == Mode.STACK) R.layout.widget_subject_card else R.layout.widget_subject_row
    val name = state.subjects[index]
    val picked = index == state.selected
    return RemoteViews(ctx.packageName, layout).apply {
        setViewVisibility(R.id.selector_plain, if (picked) View.GONE else View.VISIBLE)
        setViewVisibility(R.id.selector_picked, if (picked) View.VISIBLE else View.GONE)
        setTextViewText(R.id.selector_plain, name)
        setTextViewText(R.id.selector_picked, ctx.getString(R.string.selector_selected, name))
        setOnClickFillInIntent(R.id.selector_item, Intent().putExtra(INDEX, index))
    }
}

class SubjectRemoteViewsService : RemoteViewsService() {
    override fun onGetViewFactory(intent: Intent): RemoteViewsFactory {
        val state = SelectorState.restore(intent.data?.pathSegments?.drop(1)?.joinToString("/"))
        return object : RemoteViewsFactory {
            override fun onCreate() {}
            override fun onDestroy() {}
            override fun onDataSetChanged() {}
            override fun getCount() = state.count
            override fun getViewAt(position: Int): RemoteViews? =
                if (position in 0 until state.count) subjectRow(applicationContext, state, position) else null
            override fun getLoadingView(): RemoteViews? = null
            override fun getViewTypeCount() = 1
            override fun getItemId(position: Int) = position.toLong()
            override fun hasStableIds() = true
        }
    }
}
