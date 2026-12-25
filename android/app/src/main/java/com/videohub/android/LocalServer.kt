package com.videohub.android

import android.content.Context
import android.content.res.AssetManager
import org.json.JSONArray
import org.json.JSONObject
import java.io.BufferedInputStream
import java.io.BufferedOutputStream
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.FileInputStream
import java.io.FileOutputStream
import java.io.InputStream
import java.io.OutputStream
import java.net.HttpURLConnection
import java.net.InetAddress
import java.net.ServerSocket
import java.net.Socket
import java.net.URL
import java.net.URLDecoder
import java.net.URLEncoder
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.Executors

class LocalServer(
    private val context: Context,
    private val assets: AssetManager,
    private val settings: SettingsStore,
    private val history: HistoryStore,
    private val dm: DownloadManager
) {
    private var server: ServerSocket? = null
    private val pool = Executors.newCachedThreadPool()
    data class Preview(val url: String = "", val referer: String = "", val cookie: String = "", val localPath: String = "")
    private val previews = ConcurrentHashMap<String, Preview>()
    private var previewSeq = 0

    val port: Int get() = server?.localPort ?: 0

    fun start(): Int {
        val ss = ServerSocket(0, 50, InetAddress.getByName("127.0.0.1"))
        server = ss
        Thread {
            while (!ss.isClosed) {
                try {
                    val s = ss.accept()
                    pool.submit { handle(s) }
                } catch (_: Exception) {}
            }
        }.start()
        return ss.localPort
    }

    fun stop() {
        try { server?.close() } catch (_: Exception) {}
        pool.shutdownNow()
    }

    private fun readLine(ins: InputStream): String? {
        val b = ByteArrayOutputStream(); var c = ins.read()
        if (c == -1) return null
        while (c != -1 && c != '\n'.code) { if (c != '\r'.code) b.write(c); c = ins.read() }
        return b.toString("UTF-8")
    }

    private fun handle(socket: Socket) {
        try {
            socket.soTimeout = 30000
            val ins = BufferedInputStream(socket.getInputStream())
            val requestLine = readLine(ins) ?: return
            val parts = requestLine.split(" ")
            if (parts.size < 2) return
            val method = parts[0].uppercase(); val target = parts[1]
            val headers = mutableMapOf<String, String>()
            while (true) {
                val line = readLine(ins) ?: break
                if (line.isEmpty()) break
                val i = line.indexOf(':')
                if (i > 0) headers[line.substring(0, i).trim().lowercase()] = line.substring(i + 1).trim()
            }
            val len = headers["content-length"]?.toIntOrNull() ?: 0
            val body = ByteArray(len)
            var off = 0
            while (off < len) { val n = ins.read(body, off, len - off); if (n < 0) break; off += n }
            val out = BufferedOutputStream(socket.getOutputStream())
            val q = target.substringAfter('?', "")
            val path = target.substringBefore('?')
            try {
                route(method, path, q, body.toString(Charsets.UTF_8), headers, out)
            } catch (e: Exception) {
                try { sendJson(out, 200, JSONObject().put("ok", false).put("error", e.message ?: "请求失败")) } catch (_: Exception) {}
            }
            out.flush()
        } catch (_: Exception) {
        } finally { try { socket.close() } catch (_: Exception) {} }
    }

    private fun qmap(query: String): Map<String, String> {
        val m = HashMap<String, String>()
        if (query.isEmpty()) return m
        for (kv in query.split("&")) {
            val i = kv.indexOf('='); if (i < 0) continue
            try { m[URLDecoder.decode(kv.substring(0, i), "UTF-8")] = URLDecoder.decode(kv.substring(i + 1), "UTF-8") } catch (_: Exception) {}
        }
        return m
    }

    private fun writeHead(out: OutputStream, code: Int, type: String, len: Long, extra: Map<String, String> = emptyMap()) {
        val reason = when (code) { 200 -> "OK"; 206 -> "Partial Content"; 404 -> "Not Found"; 500 -> "Internal Server Error"; else -> "OK" }
        val sb = StringBuilder("HTTP/1.1 $code $reason\r\nContent-Type: $type\r\nCache-Control: no-store\r\nConnection: close\r\n")
        if (len >= 0) sb.append("Content-Length: $len\r\n")
        for ((k, v) in extra) sb.append("$k: $v\r\n")
        sb.append("\r\n")
        out.write(sb.toString().toByteArray(Charsets.UTF_8))
    }

    private fun sendJson(out: OutputStream, code: Int, obj: JSONObject) {
        val b = obj.toString().toByteArray(Charsets.UTF_8)
        writeHead(out, code, "application/json; charset=utf-8", b.size.toLong()); out.write(b)
    }

    private fun sendText(out: OutputStream, code: Int, text: String) {
        val b = text.toByteArray(Charsets.UTF_8)
        writeHead(out, code, "text/plain; charset=utf-8", b.size.toLong()); out.write(b)
    }

    private fun sendBytes(out: OutputStream, code: Int, bytes: ByteArray, type: String) {
        writeHead(out, code, type, bytes.size.toLong()); out.write(bytes)
    }

    private fun route(method: String, path: String, query: String, bodyText: String, headers: Map<String, String>, out: OutputStream) {
        val q = qmap(query)
        if (path.startsWith("/api/stream/")) {
            val id = path.substringAfter("/api/stream/")
            val p = previews[id]; if (p == null) return sendText(out, 404, "expired")
            return proxyRemote(out, p.url, p.referer, p.cookie, headers["range"])
        }
        if (path == "/api/file") {
            val target = q["p"] ?: return sendText(out, 404, "no path")
            val file = File(target)
            if (!file.isFile || !isInside(file, File(settings.saveDir()))) return sendText(out, 404, "not found")
            return serveFile(out, file, headers["range"])
        }
        if (!path.startsWith("/api/")) {
            return serveAsset(out, if (path == "/" || path == "/index.html") "web/index.html" else "web" + path)
        }
        val json = try { if (bodyText.isBlank()) JSONObject() else JSONObject(bodyText) } catch (_: Exception) { JSONObject() }
        when (path) {
            "/api/status" -> sendJson(out, 200, JSONObject().put("ok", true).put("version", "1.15.0-android")
                .put("saveDir", settings.saveDir()).put("concurrency", settings.concurrency())
                .put("ffmpeg", "").put("ytdlp", "").put("theme", settings.data.optString("theme", "auto"))
                .put("accent", settings.data.optString("accent", "blue")).put("autoOpenFolder", settings.data.optBoolean("autoOpenFolder", false))
                .put("platformSearch", true).put("douyinSearch", true).put("xhsSearch", true).put("android", true).put("config", ""))
            "/api/settings" -> {
                if (method == "GET") sendJson(out, 200, JSONObject().put("ok", true).also { for (k in settings.data.keys()) it.put(k, settings.data.opt(k)) })
                else {
                    settings.update(json)
                    sendJson(out, 200, JSONObject().put("ok", true))
                }
            }
            "/api/settings/cookie" -> {
                val platform = json.optString("platform"); val cookie = json.optString("cookie")
                val patch = JSONObject()
                when (platform) { "bili" -> patch.put("biliCookie", cookie); "douyin" -> patch.put("douyinCookie", cookie); "xhs" -> patch.put("xhsCookie", cookie) }
                settings.update(patch); sendJson(out, 200, JSONObject().put("ok", true))
            }
            "/api/search" -> {
                val kw = q["q"] ?: ""; val source = q["source"] ?: "bili"
                val items = JSONArray(); val errors = JSONArray()
                if (kw.isNotBlank()) {
                    if (source == "bili" || source == "all") {
                        try { Platforms.biliSearch(kw, settings.data).forEach { items.put(it) } }
                        catch (e: Exception) { errors.put("【哔哩哔哩】" + (e.message ?: "搜索失败")) }
                    }
                    if (source == "xhs" || source == "all") {
                        try { Platforms.xhsSearch(kw).forEach { items.put(it) } }
                        catch (e: Exception) { errors.put("【小红书】" + (e.message ?: "搜索失败")) }
                    }
                    if (source == "douyin" || source == "all") {
                        try { Platforms.douyinSearch(kw, settings.data).forEach { items.put(it) } }
                        catch (e: Exception) { errors.put("【抖音】" + (e.message ?: "搜索失败")) }
                    }
                }
                sendJson(out, 200, JSONObject().put("ok", true).put("items", items).put("errors", errors))
            }
            "/api/resolve" -> {
                val item = Platforms.resolveText(json.optString("text"), settings.data)
                sendJson(out, 200, JSONObject().put("ok", true).put("items", JSONArray().put(item)))
            }
            "/api/qualities" -> {
                val item = json.optJSONObject("item") ?: JSONObject()
                val qs = JSONArray(); Platforms.qualitiesFor(item, settings.data).forEach { qs.put(it) }
                sendJson(out, 200, JSONObject().put("ok", true).put("qualities", qs))
            }
            "/api/download" -> {
                val item = json.optJSONObject("item") ?: JSONObject(); val q = json.optJSONObject("quality") ?: JSONObject()
                val t = dm.submit(item, q); sendJson(out, 200, JSONObject().put("ok", true).put("id", t.id))
            }
            "/api/downloadBatch" -> {
                val arr = json.optJSONArray("items") ?: JSONArray(); val ids = JSONArray()
                for (i in 0 until arr.length()) {
                    val e = arr.optJSONObject(i) ?: continue
                    val item = e.optJSONObject("item") ?: e
                    val q = e.optJSONObject("quality") ?: JSONObject()
                    if (item.optString("title").isNotEmpty()) ids.put(dm.submit(item, q).id)
                }
                sendJson(out, 200, JSONObject().put("ok", true).put("ids", ids))
            }
            "/api/tasks" -> sendJson(out, 200, JSONObject().put("ok", true).put("tasks", dm.listJson())
                .put("active", dm.activeCount()).put("history", history.all()))
            "/api/history" -> sendJson(out, 200, JSONObject().put("ok", true).put("items", history.all()))
            "/api/history/remove" -> { history.remove(json.optString("id")); sendJson(out, 200, JSONObject().put("ok", true)) }
            "/api/history/clear" -> { history.clear(); sendJson(out, 200, JSONObject().put("ok", true)) }
            "/api/history/delete-file" -> {
                val rec = history.find(json.optString("id")) ?: return sendJson(out, 200, JSONObject().put("ok", false).put("error", "找不到这条下载记录"))
                val p = rec.optString("out")
                if (p.isEmpty()) return sendJson(out, 200, JSONObject().put("ok", false).put("error", "这条记录没有对应文件"))
                val target = File(p)
                if (!isInside(target, File(settings.saveDir()))) return sendJson(out, 200, JSONObject().put("ok", false).put("error", "这个位置不能删除"))
                try { if (target.isDirectory) target.deleteRecursively() else target.delete(); history.markDeleted(p) } catch (_: Exception) {}
                sendJson(out, 200, JSONObject().put("ok", true))
            }
            "/api/cancel" -> { dm.cancel(json.optString("id")); sendJson(out, 200, JSONObject().put("ok", true)) }
            "/api/clear" -> { dm.listJson(); sendJson(out, 200, JSONObject().put("ok", true)) }
            "/api/preview" -> {
                val item = json.optJSONObject("item") ?: JSONObject(); val quality = json.optJSONObject("quality") ?: JSONObject()
                val kind = quality.optString("kind")
                val urls = quality.optJSONArray("urls")
                if (kind == "image" && urls != null) {
                    val res = JSONArray()
                    for (i in 0 until urls.length()) {
                        val u = urls.optString(i); if (u.isEmpty()) continue
                        val id = "p" + (++previewSeq) + "-" + System.currentTimeMillis().toString(36)
                        previews[id] = Preview(u, Platforms.refererFor(item.optString("site"), item.optString("pageUrl")), Platforms.cookieFor(item.optString("site"), settings.data))
                        res.put("/api/stream/$id")
                    }
                    return sendJson(out, 200, JSONObject().put("ok", true).put("kind", "image").put("images", res))
                }
                val u = (if (urls != null && urls.length() > 0) urls.optString(0) else quality.optString("videoUrl"))
                if (u.isEmpty()) return sendJson(out, 200, JSONObject().put("ok", false).put("error", "这个清晰度没有可直接播放的地址"))
                val id = "p" + (++previewSeq) + "-" + System.currentTimeMillis().toString(36)
                previews[id] = Preview(u, Platforms.refererFor(item.optString("site"), item.optString("pageUrl")), Platforms.cookieFor(item.optString("site"), settings.data))
                sendJson(out, 200, JSONObject().put("ok", true).put("kind", "video").put("url", "/api/stream/$id").put("muxed", true))
            }
            "/api/thumb" -> {
                val u = q["u"] ?: return sendText(out, 404, "no url")
                val c = URL(u).openConnection() as HttpURLConnection; c.connectTimeout = 15000; c.readTimeout = 20000
                c.setRequestProperty("User-Agent", Platforms.UA_PC); c.setRequestProperty("Referer", Platforms.refererForUrl(u))
                try {
                    val code = c.responseCode; if (code !in 200..299) return sendText(out, 404, "fail")
                    val bytes = c.inputStream.use { it.readBytes() }
                    sendBytes(out, 200, bytes, c.contentType ?: "image/jpeg")
                } finally { c.disconnect() }
            }
            "/api/open" -> { OpenHelper.open(context, json.optString("path")); sendJson(out, 200, JSONObject().put("ok", true)) }
            "/api/uninstall" -> sendJson(out, 200, JSONObject().put("ok", true).put("installed", false).put("message", "Android 请在系统设置里卸载应用"))
            "/api/check-update" -> sendJson(out, 200, JSONObject().put("ok", true).put("hasUpdate", false))
            "/api/edit/records" -> sendJson(out, 200, JSONObject().put("ok", true).put("items", JSONArray()))
            "/api/edit/draft" -> sendJson(out, 200, JSONObject().put("ok", true))
            "/api/convert/sources" -> sendJson(out, 200, JSONObject().put("ok", true).put("items", JSONArray()))
            "/api/wrapper/poll" -> sendText(out, 200, "active=0\npercent=0\n")
            "/api/bye" -> sendJson(out, 200, JSONObject().put("ok", true))
            else -> sendJson(out, 404, JSONObject().put("ok", false).put("error", "not found"))
        }
    }

    private fun isInside(file: File, dir: File): Boolean {
        return try { file.canonicalPath.startsWith(dir.canonicalPath + File.separator) || file.canonicalFile == dir.canonicalFile } catch (_: Exception) { false }
    }

    private fun serveAsset(out: OutputStream, path: String) {
        try {
            val p = path.replace("..", "")
            val bytes = assets.open(p).use { it.readBytes() }
            val type = when { p.endsWith(".html") -> "text/html; charset=utf-8"; p.endsWith(".js") -> "application/javascript; charset=utf-8"
                p.endsWith(".css") -> "text/css; charset=utf-8"; p.endsWith(".png") -> "image/png"; p.endsWith(".jpg") -> "image/jpeg"; else -> "application/octet-stream" }
            sendBytes(out, 200, bytes, type)
        } catch (_: Exception) { sendText(out, 404, "not found") }
    }

    private fun serveFile(out: OutputStream, file: File, rangeHeader: String?) {
        val total = file.length()
        var start = 0L; var end = total - 1; var partial = false
        if (!rangeHeader.isNullOrEmpty()) {
            val m = Regex("bytes=(\\d*)-(\\d*)").find(rangeHeader)
            if (m != null) {
                val a = m.groupValues[1].toLongOrNull(); val b = m.groupValues[2].toLongOrNull()
                if (a != null) { start = a; end = b ?: total - 1; partial = true }
            }
        }
        if (end >= total) end = total - 1
        if (start < 0 || start > end) return sendText(out, 404, "range")
        val len = end - start + 1
        val type = when (file.extension.lowercase()) { "mp4" -> "video/mp4"; "m4a" -> "audio/mp4"; "jpg", "jpeg" -> "image/jpeg"; "png" -> "image/png"; "webp" -> "image/webp"; "mp3" -> "audio/mpeg"; else -> "application/octet-stream" }
        val extra = if (partial) mapOf("Content-Range" to "bytes $start-$end/$total", "Accept-Ranges" to "bytes") else mapOf("Accept-Ranges" to "bytes")
        writeHead(out, if (partial) 206 else 200, type, len, extra)
        FileInputStream(file).use { ins -> ins.skip(start); var left = len; val buf = ByteArray(64 * 1024); while (left > 0) { val n = ins.read(buf, 0, minOf(buf.size.toLong(), left).toInt()); if (n < 0) break; out.write(buf, 0, n); left -= n } }
    }

    private fun proxyRemote(out: OutputStream, url: String, referer: String, cookie: String, rangeHeader: String?) {
        val c = URL(url).openConnection() as HttpURLConnection
        c.connectTimeout = 15000; c.readTimeout = 60000; c.instanceFollowRedirects = true
        c.setRequestProperty("User-Agent", Platforms.UA_PC)
        if (referer.isNotEmpty()) c.setRequestProperty("Referer", referer)
        if (cookie.isNotEmpty()) c.setRequestProperty("Cookie", cookie)
        if (!rangeHeader.isNullOrEmpty()) c.setRequestProperty("Range", rangeHeader)
        try {
            val code = c.responseCode
            if (code !in 200..299 && code != 206) return sendText(out, 502, "upstream $code")
            val type = c.contentType ?: "video/mp4"
            val extra = mutableMapOf<String, String>()
            c.getHeaderField("Content-Range")?.let { extra["Content-Range"] = it }
            c.getHeaderField("Content-Length")?.let { extra["Content-Length"] = it }
            writeHead(out, code, type, -1, extra)
            c.inputStream.use { ins -> val buf = ByteArray(64 * 1024); while (true) { val n = ins.read(buf); if (n < 0) break; out.write(buf, 0, n) } }
        } finally { c.disconnect() }
    }
}
