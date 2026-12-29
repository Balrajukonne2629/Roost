package com.roost.academic.widget

import java.time.Instant
import java.util.Locale
import org.json.JSONArray
import org.json.JSONObject

// A locally started timer stays local until Stop, even after connectivity returns.
internal data class OfflineFocus(
    val start: Long, val since: Long = start, val paused: Boolean = false,
    val breaks: Long = 0, val count: Int = 0
) {
    val deadline get() = if (paused) since + 7200000L else start + breaks + 21600000L
    fun elapsedBreaks(at: Long) = breaks + if (paused) (at - since).coerceIn(0, 7200000L) else 0
    fun focusSeconds(at: Long) = ((at.coerceAtMost(deadline) - start - elapsedBreaks(at)) / 1000)
        .coerceIn(1, 21600)

    fun transition(at: Long): OfflineFocus {
        require(at in since until deadline)
        return copy(since = at, paused = !paused, breaks = elapsedBreaks(at),
            count = if (paused) count else count + 1)
    }

    fun interval() = String.format(Locale.ROOT, "%02d:%02d:%02d.%03d",
        breaks / 3600000, breaks / 60000 % 60, breaks / 1000 % 60, breaks % 1000)

    companion object {
        fun read(row: JSONObject) = OfflineFocus(
            Instant.parse(row.getString("started_at")).toEpochMilli(),
            Instant.parse(row.getString("state_since")).toEpochMilli(),
            row.getString("state") == "break", row.getLong("localBreakMs"), row.getInt("break_count"))
    }
}

internal fun RoostWidgetStore.changeLocal(command: TimerCommand) {
    require(command.owner == user && pending == null)
    val now = command.at
    if (command.action == Action.LOCAL_START) {
        require(active == null && command.team.isNotBlank() && command.subject.trim().length in 1..120)
        val instant = Instant.ofEpochMilli(now).toString()
        state.put("team", command.team)
        complete(JSONObject().put("session_id", command.session).put("user_id", user)
            .put("team_id", command.team).put("subject", command.subject.trim())
            .put("started_at", instant).put("state_since", instant).put("state", "studying")
            .put("localBreakMs", 0).put("breaks", "00:00:00").put("break_count", 0).put("seq", 0),
            "Local · saves after Stop")
        return
    }
    val row = requireNotNull(active)
    require(row.getString("session_id") == command.session && row.getString("team_id") == command.team &&
        row.getInt("seq") == command.seq && row.getString("user_id") == user)
    val focus = OfflineFocus.read(row)
    if (command.isStop || now >= focus.deadline) {
        queue(command.copy(action = Action.SAVE_LOCAL, at = now.coerceIn(focus.since, focus.deadline)
            .coerceAtLeast(focus.start + 1)))
        return
    }
    require(TimerCommand.transition(command.action.name, row.getString("state")) == command.action)
    val next = focus.transition(now)
    row.put("state_since", Instant.ofEpochMilli(now).toString()).put("seq", command.seq + 1)
        .put("state", if (next.paused) "break" else "studying").put("localBreakMs", next.breaks)
        .put("breaks", next.interval()).put("break_count", next.count)
    complete(row, if (next.paused) "Local · on break" else "Local · saves after Stop")
}

// Same insert as manual history. Never upsert over a user's edited session.
internal fun saveLocalHistory(command: TimerCommand, row: JSONObject, token: String) {
    val focus = OfflineFocus.read(row)
    val body = JSONObject().put("id", command.session).put("user_id", command.owner)
        .put("team_id", command.team).put("subject", command.subject)
        .put("started_at", Instant.ofEpochMilli(focus.start).toString())
        .put("ended_at", Instant.ofEpochMilli(command.at).toString())
        .put("focus_seconds", focus.focusSeconds(command.at))
        .put("break_seconds", focus.elapsedBreaks(command.at) / 1000).put("break_count", focus.count)
    val path = "/rest/v1/study_sessions"
    insertHistoryOnce({ LocalApi.request(path, body, token) }) {
        val query = "?select=id,started_at,ended_at&id=eq.${command.session}" +
            "&user_id=eq.${command.owner}&team_id=eq.${command.team}"
        val rows = JSONArray(LocalApi.request(path + query, JSONObject(), token, "GET"))
        check(rows.length() == 1)
        val saved = rows.getJSONObject(0)
        saved.getString("id") == command.session &&
            Instant.parse(saved.getString("started_at")).toEpochMilli() == focus.start &&
            Instant.parse(saved.getString("ended_at")).toEpochMilli() == command.at
    }
}

// A lost response can cause a duplicate-key retry. Confirm the original row before clearing.
internal fun insertHistoryOnce(insert: () -> Unit, matches: () -> Boolean) {
    try {
        insert()
    } catch (e: ApiFailure) {
        if (e.code != "23505") throw e
    }
    check(matches())
}
