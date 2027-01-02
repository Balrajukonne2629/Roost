package com.roost.academic.widget

internal data class Login(
    val user: String, val access: String, val refresh: String,
    val expires: Long, val profile: String, val remember: Boolean
)

internal class LoginRequired : Exception()
internal class Unauthorized : Exception()

// All callers (including workers) share one process and one rotation lock.
internal class SessionOwner(
    private val persist: (Login?) -> Unit,
    private val rotate: (String) -> Login,
    initial: Login? = null
) {
    @Volatile var current = initial
        private set

    @Synchronized fun replace(login: Login?) {
        persist(login?.takeIf { it.remember })
        current = login
    }

    @Synchronized fun handoff(login: Login) {
        // A crash after durable handoff must never reinstall an older token.
        if (current == null) replace(login)
    }

    @Synchronized fun requireLogin(user: String, now: Long, rejected: String? = null): Login {
        val old = current?.takeIf { it.user == user } ?: throw LoginRequired()
        if (old.expires > now + 60 && old.access != rejected) return old
        try {
            val next = rotate(old.refresh).copy(remember = old.remember)
            if (next.user != old.user) throw Unauthorized()
            replace(next)
            return next
        } catch (_: Unauthorized) {
            replace(null)
            throw LoginRequired()
        }
    }
}
