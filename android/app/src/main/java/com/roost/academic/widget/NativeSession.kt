package com.roost.academic.widget

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.AtomicFile
import com.roost.academic.BuildConfig
import org.json.JSONObject
import java.io.File
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

internal class ApiFailure(val status: Int, val code: String) : IOException()

internal object LocalApi {
    val url = BuildConfig.SPIKE_URL.also {
        check((BuildConfig.DEBUG && it == "http://127.0.0.1:54321") ||
            it.matches(Regex("""https://[a-z0-9]+\.supabase\.co""")))
    }

    fun request(path: String, body: JSONObject, access: String? = null, method: String = "POST"): String {
        check(BuildConfig.SPIKE_KEY.isNotBlank())
        check(!path.startsWith("/rest/") || !access.isNullOrBlank())
        val http = URL(url + path).openConnection() as HttpURLConnection
        try {
            http.instanceFollowRedirects = false
            http.connectTimeout = 4000
            http.readTimeout = 8000
            http.requestMethod = method
            http.setRequestProperty("apikey", BuildConfig.SPIKE_KEY)
            http.setRequestProperty("Content-Type", "application/json")
            if (access != null) http.setRequestProperty("Authorization", "Bearer $access")
            if (method != "GET") {
                http.doOutput = true
                http.outputStream.use { it.write(body.toString().toByteArray()) }
            }
            val status = http.responseCode
            if (status !in 200..299) {
                val error = http.errorStream?.bufferedReader()?.use { it.readText() }.orEmpty()
                val json = runCatching { JSONObject(error) }.getOrNull()
                throw ApiFailure(status, json?.optString("error_code")?.ifEmpty { json.optString("code") }.orEmpty())
            }
            return http.inputStream.bufferedReader().use { it.readText() }
        } finally {
            http.disconnect()
        }
    }
}

internal fun JSONObject.login(remember: Boolean): Login {
    val profile = getJSONObject("user")
    val access = getString("access_token")
    val refresh = getString("refresh_token")
    require(access.isNotBlank() && refresh.isNotBlank())
    return Login(profile.getString("id"), access, refresh,
        optLong("expires_at", System.currentTimeMillis() / 1000 + optLong("expires_in", 0)),
        profile.toString(), remember)
}

private class Vault(context: Context) {
    private val file = AtomicFile(File(context.noBackupFilesDir,
        if (LocalApi.url == "http://127.0.0.1:54321") "widget-login-v1" else "widget-login-" + URL(LocalApi.url).host))
    private val alias = "roost-local-session"
    private fun key(): SecretKey {
        val store = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
        (store.getKey(alias, null) as? SecretKey)?.let { return it }
        return KeyGenerator.getInstance("AES", "AndroidKeyStore").run {
            init(KeyGenParameterSpec.Builder(alias, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).build())
            generateKey()
        }
    }

    fun save(value: Login?) {
        if (value == null) {
            file.delete()
            check(!file.baseFile.exists())
            return
        }
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.ENCRYPT_MODE, key())
        val json = JSONObject().put("access_token", value.access).put("refresh_token", value.refresh)
            .put("expires_at", value.expires).put("user", JSONObject(value.profile))
        val bytes = cipher.iv + cipher.doFinal(json.toString().toByteArray())
        val out = file.startWrite()
        try {
            out.write(bytes)
            file.finishWrite(out)
        } catch (e: IOException) {
            file.failWrite(out)
            throw e
        }
    }

    fun load(): Login? {
        if (!file.baseFile.exists()) return null
        val bytes = file.readFully()
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.DECRYPT_MODE, key(), GCMParameterSpec(128, bytes, 0, 12))
        return JSONObject(String(cipher.doFinal(bytes, 12, bytes.size - 12))).login(true)
    }
}

internal object NativeSession {
    @Volatile private var instance: SessionOwner? = null
    fun owner(context: Context): SessionOwner = instance ?: synchronized(this) {
        instance ?: run {
            val vault = Vault(context)
            SessionOwner(vault::save, { token ->
                try {
                    JSONObject(LocalApi.request("/auth/v1/token?grant_type=refresh_token",
                        JSONObject().put("refresh_token", token))).login(true)
                } catch (e: ApiFailure) {
                    if (e.status in listOf(400, 401, 403)) throw Unauthorized()
                    throw e
                }
            }, vault.load()).also { instance = it }
        }
    }
}
