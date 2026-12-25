package com.videohub.android

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject
import java.io.File

class HistoryStore(context: Context) {
    private val file = File(context.filesDir, "history.json")
    private val lock = Any()
    private var items = JSONArray()

    init { load() }

    private fun load() {
        try {
            if (file.isFile) {
                val raw = file.readText()
                if (raw.isNotBlank()) items = JSONArray(raw)
            }
        } catch (_: Exception) { items = JSONArray() }
    }

    private fun save() {
        try { file.writeText(items.toString()) } catch (_: Exception) {}
    }

    fun all(): JSONArray = synchronized(lock) { JSONArray(items.toString()) }

    fun add(rec: JSONObject) {
        synchronized(lock) {
            val out = JSONArray()
            out.put(rec)
            val id = rec.optString("id")
            for (i in 0 until items.length()) {
                val x = items.optJSONObject(i) ?: continue
                if (x.optString("id") != id) out.put(x)
                if (out.length() >= 200) break
            }
            items = out
            save()
        }
    }

    fun remove(id: String) {
        synchronized(lock) {
            val out = JSONArray()
            for (i in 0 until items.length()) {
                val x = items.optJSONObject(i) ?: continue
                if (x.optString("id") != id) out.put(x)
            }
            items = out; save()
        }
    }

    fun clear() { synchronized(lock) { items = JSONArray(); save() } }

    fun find(id: String): JSONObject? = synchronized(lock) {
        for (i in 0 until items.length()) {
            val x = items.optJSONObject(i) ?: continue
            if (x.optString("id") == id) return x
        }
        null
    }

    fun markDeleted(path: String) {
        synchronized(lock) {
            for (i in 0 until items.length()) {
                val x = items.optJSONObject(i) ?: continue
                if (x.optString("out") == path) x.put("fileDeleted", true)
            }
            save()
        }
    }
}
