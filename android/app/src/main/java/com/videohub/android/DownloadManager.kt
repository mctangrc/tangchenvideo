package com.videohub.android

import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.io.FileOutputStream
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicInteger

class DownloadManager(private val settings: SettingsStore, private val history: HistoryStore) {
    data class Task(
        val id: String,
        val item: JSONObject,
        var quality: JSONObject,
        @Volatile var state: String = "queued",
        @Volatile var msg: String = "排队中",
        @Volatile var done: Long = 0,
        @Volatile var total: Long = -1,
        @Volatile var speed: Long = 0,
        @Volatile var out: String = "",
        @Volatile var canceled: Boolean = false,
        val startedAt: Long = System.currentTimeMillis()
    )

    private val tasks = ConcurrentHashMap<String, Task>()
    private val order = ArrayList<String>()
    private val lock = Any()
    private val pool = Executors.newFixedThreadPool(3)
    private val seq = AtomicInteger(0)

    fun submit(item: JSONObject, quality: JSONObject): Task {
        val id = "a" + seq.incrementAndGet() + "-" + System.currentTimeMillis().toString(36)
        val t = Task(id, item, quality)
        tasks[id] = t
        synchronized(lock) { order.add(id) }
        pool.submit { run(t) }
        return t
    }

    fun cancel(id: String) { tasks[id]?.canceled = true }

    fun activeCount(): Int = tasks.values.count { it.state !in setOf("done", "fail", "cancel") }

    fun listJson(): JSONArray {
        val ids = synchronized(lock) { order.toList() }
        val out = JSONArray()
        for (id in ids) {
            val t = tasks[id] ?: continue
            out.put(JSONObject().put("id", t.id).put("item", t.item).put("quality", t.quality)
                .put("state", t.state).put("msg", t.msg).put("done", t.done).put("total", t.total)
                .put("speed", t.speed).put("out", t.out))
        }
        return out
    }

    private fun safeName(s: String): String {
        var x = s.replace(Regex("[\\\\/:*?\"<>|\\r\\n]+"), "_").trim().trimEnd('.')
        if (x.isEmpty()) x = "视频"
        if (x.length > 90) x = x.take(90)
        return x
    }

    private fun uniqueFile(dir: File, base: String, ext: String): File {
        var f = File(dir, "$base.${ext.ifEmpty { "mp4" }}")
        var i = 1
        while (f.exists()) { f = File(dir, "$base ($i).${ext.ifEmpty { "mp4" }}"); i++ }
        return f
    }

    private fun uniqueDir(dir: File, base: String): File {
        var f = File(dir, base); var i = 1
        while (f.exists()) { f = File(dir, "$base ($i)"); i++ }
        return f
    }

    private fun headersFor(item: JSONObject): Map<String, String> {
        val site = item.optString("site")
        val h = mutableMapOf<String, String>()
        h["User-Agent"] = Platforms.UA_PC
        val page = item.optString("pageUrl")
        h["Referer"] = Platforms.refererFor(site, page)
        val ck = Platforms.cookieFor(site, settings.data)
        if (ck.isNotEmpty()) h["Cookie"] = ck
        return h
    }

    private fun openConn(url: String, item: JSONObject): HttpURLConnection {
        val c = URL(url).openConnection() as HttpURLConnection
        c.connectTimeout = 15000; c.readTimeout = 60000; c.instanceFollowRedirects = true; c.useCaches = false
        headersFor(item).forEach { (k, v) -> c.setRequestProperty(k, v) }
        return c
    }

    private fun streamTo(c: HttpURLConnection, out: FileOutputStream, task: Task, baseDone: Long) {
        val code = c.responseCode
        if (code !in 200..299) throw RuntimeException("下载失败 HTTP $code")
        val len = c.contentLengthLong
        if (len > 0) task.total = baseDone + len
        val buf = ByteArray(64 * 1024)
        c.inputStream.use { ins ->
            while (true) {
                if (task.canceled) throw RuntimeException("__cancel__")
                val n = ins.read(buf)
                if (n < 0) break
                out.write(buf, 0, n)
                task.done += n
            }
        }
        c.disconnect()
    }

    private fun downloadFile(task: Task, urls: List<String>, dir: File, base: String, ext: String): String {
        val out = uniqueFile(dir, base, ext)
        val tmp = File(dir, ".${out.name}.part")
        if (tmp.exists()) tmp.delete()
        var baseDone = 0L
        try {
            FileOutputStream(tmp, false).use { fos ->
                for (u in urls) {
                    if (task.canceled) throw RuntimeException("__cancel__")
                    val c = openConn(u, task.item)
                    try { streamTo(c, fos, task, baseDone) } finally { c.disconnect() }
                    baseDone = task.done
                }
            }
            if (out.exists()) out.delete()
            if (!tmp.renameTo(out)) { tmp.copyTo(out, true); tmp.delete() }
            task.total = out.length(); task.done = out.length()
            return out.absolutePath
        } catch (e: Exception) {
            try { tmp.delete() } catch (_: Exception) {}
            throw e
        }
    }

    private fun downloadImages(task: Task, urls: List<String>, dir: File, base: String, ext: String): String {
        val folder = uniqueDir(dir, base); folder.mkdirs()
        task.total = urls.size.toLong(); task.done = 0
        for ((i, u) in urls.withIndex()) {
            if (task.canceled) throw RuntimeException("__cancel__")
            task.msg = "图片 ${i + 1}/${urls.size}"
            val target = File(folder, String.format("%02d.%s", i + 1, ext.ifEmpty { "jpg" }))
            val c = openConn(u, task.item)
            try {
                if (c.responseCode !in 200..299) throw RuntimeException("图片下载失败 HTTP ${c.responseCode}")
                c.inputStream.use { ins -> FileOutputStream(target).use { fos -> ins.copyTo(fos, 64 * 1024) } }
            } finally { c.disconnect() }
            task.done = (i + 1).toLong()
        }
        return folder.absolutePath
    }

    private fun recordTask(t: Task, kindOverride: String? = null) {
        val kind = kindOverride ?: t.quality.optString("kind")
        var size = 0L; var count = 0
        if (t.state == "done") {
            val f = File(t.out)
            if (f.exists()) {
                if (f.isDirectory) count = f.listFiles()?.size ?: 0 else size = f.length()
            }
        }
        val rec = JSONObject()
            .put("id", t.id).put("title", t.item.optString("title")).put("site", t.item.optString("site"))
            .put("author", t.item.optString("author")).put("pageUrl", t.item.optString("pageUrl"))
            .put("kind", kind).put("quality", t.quality.optString("label"))
            .put("state", t.state).put("msg", t.msg).put("out", t.out)
            .put("size", size).put("count", count).put("time", System.currentTimeMillis())
        history.add(rec)
    }

    private fun run(t: Task) {
        var kind = t.quality.optString("kind")
        try {
            if (kind.isEmpty()) {
                t.state = "resolve"; t.msg = "解析中…"
                val qs = Platforms.qualitiesFor(t.item, settings.data)
                if (qs.isEmpty()) throw RuntimeException("没有可用清晰度")
                t.quality = qs[0]; kind = t.quality.optString("kind")
            }
            val dir = File(settings.saveDir()); dir.mkdirs()
            val base = safeName(t.item.optString("title") + (if (t.item.optString("author").isNotEmpty()) " - " + t.item.optString("author") else ""))
            t.state = "download"; t.msg = "下载中…"
            if (kind == "image") {
                val arr = t.quality.optJSONArray("urls") ?: JSONArray()
                val urls = (0 until arr.length()).mapNotNull { arr.optString(it).takeIf { u -> u.isNotEmpty() } }
                if (urls.isEmpty()) throw RuntimeException("没有图片地址")
                t.out = downloadImages(t, urls, dir, base, t.quality.optString("ext", "jpg"))
                t.msg = "${urls.size} 张图片"
                t.state = "done"
            } else if (kind == "file") {
                val arr = t.quality.optJSONArray("urls") ?: JSONArray()
                val urls = (0 until arr.length()).mapNotNull { arr.optString(it).takeIf { u -> u.isNotEmpty() } }
                if (urls.isEmpty()) throw RuntimeException("没有下载地址")
                t.out = downloadFile(t, urls, dir, base, t.quality.optString("ext", "mp4"))
                t.msg = File(t.out).name
                t.state = "done"
            } else if (kind == "dash") {
                throw RuntimeException("Android 核心版暂不支持 DASH 音视频分离下载")
            } else throw RuntimeException("不支持的下载类型")
        } catch (e: Exception) {
            if (t.canceled || e.message == "__cancel__") { t.state = "cancel"; t.msg = "已取消" }
            else { t.state = "fail"; t.msg = e.message ?: "下载失败" }
        } finally {
            try { recordTask(t, kind) } catch (_: Exception) {}
        }
    }
}
