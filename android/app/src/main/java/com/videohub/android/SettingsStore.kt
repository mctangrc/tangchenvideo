package com.videohub.android

import android.content.Context
import org.json.JSONObject
import java.io.File

class SettingsStore(context: Context, defaultSaveDir: String) {
    private val file = File(context.filesDir, "settings.json")
    private val defaults = JSONObject()
        .put("saveDir", defaultSaveDir)
        .put("concurrency", 3)
        .put("biliCookie", "")
        .put("douyinCookie", "")
        .put("xhsCookie", "")
        .put("proxy", "")
        .put("theme", "auto")
        .put("accent", "blue")
        .put("autoOpenFolder", false)
    var data: JSONObject = JSONObject(defaults.toString())
        private set
    private val lock = Any()

    init {
        try {
            if (file.isFile) {
                val saved = JSONObject(file.readText())
                for (k in defaults.keys()) if (saved.has(k)) data.put(k, saved.opt(k))
            }
        } catch (_: Exception) {}
    }

    fun update(patch: JSONObject) {
        synchronized(lock) {
            val keys = listOf("saveDir", "concurrency", "biliCookie", "douyinCookie", "xhsCookie", "proxy", "theme", "accent", "autoOpenFolder")
            for (k in keys) if (patch.has(k)) data.put(k, patch.opt(k))
            try { file.writeText(data.toString(2)) } catch (_: Exception) {}
        }
    }

    fun saveDir(): String = data.optString("saveDir", defaults.optString("saveDir"))
    fun concurrency(): Int = data.optInt("concurrency", 3).coerceIn(1, 8)
    fun biliCookie(): String = data.optString("biliCookie", "")
    fun douyinCookie(): String = data.optString("douyinCookie", "")
    fun xhsCookie(): String = data.optString("xhsCookie", "")
}
