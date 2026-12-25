package com.videohub.android

import org.json.JSONArray
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder
import java.security.MessageDigest
import java.security.SecureRandom
import java.util.UUID

object Platforms {
    const val UA_PC = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
    const val UA_MOBILE = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1"
    private const val SECSALT = "A96D855A08C0A9707F8BEF0D9A527E4E"

    data class Resp(val code: Int, val text: String, val headers: Map<String, List<String>>, val url: String)

    fun req(url: String, method: String = "GET", headers: Map<String, String> = emptyMap(), body: String? = null, timeout: Int = 30000, follow: Boolean = true): Resp {
        val conn = URL(url).openConnection() as HttpURLConnection
        conn.requestMethod = method
        conn.connectTimeout = timeout
        conn.readTimeout = timeout
        conn.instanceFollowRedirects = follow
        conn.useCaches = false
        headers.forEach { (k, v) -> conn.setRequestProperty(k, v) }
        if (body != null) {
            val bytes = body.toByteArray(Charsets.UTF_8)
            conn.doOutput = true
            conn.setFixedLengthStreamingMode(bytes.size)
            conn.outputStream.use { it.write(bytes) }
        }
        val code = conn.responseCode
        val stream = if (code in 200..299) conn.inputStream else conn.errorStream
        val text = stream?.bufferedReader(Charsets.UTF_8)?.use { it.readText() } ?: ""
        val hs = mutableMapOf<String, List<String>>()
        conn.headerFields?.forEach { (k, v) -> if (k != null) hs[k.lowercase()] = v }
        val finalUrl = conn.url.toString()
        conn.disconnect()
        return Resp(code, text, hs, finalUrl)
    }

    private fun header(resp: Resp, name: String): String {
        return resp.headers[name.lowercase()]?.firstOrNull() ?: ""
    }

    private fun jsonObject(resp: Resp): JSONObject {
        try { return JSONObject(resp.text) }
        catch (_: Exception) { throw RuntimeException("平台返回异常（HTTP ${resp.code}）：" + resp.text.take(80)) }
    }

    private fun getJson(url: String, headers: Map<String, String> = emptyMap(), timeout: Int = 30000): JSONObject {
        return jsonObject(req(url, "GET", headers, null, timeout))
    }

    private fun postJson(url: String, body: String, headers: Map<String, String> = emptyMap(), timeout: Int = 30000): JSONObject {
        val h = headers.toMutableMap()
        h.putIfAbsent("Content-Type", "application/json;charset=UTF-8")
        return jsonObject(req(url, "POST", h, body, timeout))
    }

    fun md5(s: String): String = MessageDigest.getInstance("MD5").digest(s.toByteArray(Charsets.UTF_8))
        .joinToString("") { "%02x".format(it) }

    private fun randomHex(n: Int): String {
        val b = ByteArray(n); SecureRandom().nextBytes(b)
        return b.joinToString("") { "%02x".format(it) }
    }

    private fun enc(s: String): String = URLEncoder.encode(s, "UTF-8")

    fun num(v: Any?): Long = when (v) {
        null, JSONObject.NULL -> 0L
        is Number -> v.toLong()
        is String -> v.toDoubleOrNull()?.toLong() ?: 0L
        else -> 0L
    }

    private fun wan(v: Long): String {
        if (v <= 0) return "0"
        if (v >= 100000000L) return String.format("%.1f亿", v / 100000000.0)
        if (v >= 10000L) return String.format("%.1f万", v / 10000.0)
        return v.toString()
    }

    private fun stripTags(s: String?): String {
        var t = (s ?: "").replace(Regex("<[^>]+>"), "")
        t = t.replace("&amp;", "&").replace("&quot;", "\"").replace("&#39;", "'")
            .replace("&lt;", "<").replace("&gt;", ">").replace("&nbsp;", " ")
        return t
    }

    private fun cookieGet(raw: String, name: String): String {
        for (part in raw.split(";")) {
            val i = part.indexOf('=')
            if (i > 0 && part.substring(0, i).trim() == name) return part.substring(i + 1).trim()
        }
        return ""
    }

    private fun parseDuration(v: Any?): Long {
        if (v is Number) return v.toLong()
        val s = v?.toString() ?: return -1L
        val parts = s.split(":").mapNotNull { it.trim().toLongOrNull() }
        if (parts.isEmpty()) return -1L
        var total = 0L
        for (p in parts) total = total * 60 + p
        return total
    }

    fun sliceJSON(s: String, start: Int): String {
        if (start < 0 || start >= s.length) return ""
        var depth = 0; var inStr = false; var esc = false
        for (i in start until s.length) {
            val c = s[i]
            if (inStr) {
                if (esc) esc = false else if (c == '\\') esc = true else if (c == '"') inStr = false
                continue
            }
            if (c == '"') { inStr = true; continue }
            if (c == '{' || c == '[') depth++
            else if (c == '}' || c == ']') {
                depth--
                if (depth == 0) return s.substring(start, i + 1)
            }
        }
        return ""
    }

    private fun findObject(v: Any?, depth: Int = 0, pred: (JSONObject) -> Boolean): JSONObject? {
        if (depth > 8 || v == null || v == JSONObject.NULL) return null
        if (v is JSONObject) {
            if (pred(v)) return v
            for (k in v.keys()) {
                val r = findObject(v.opt(k), depth + 1, pred)
                if (r != null) return r
            }
        } else if (v is JSONArray) {
            for (i in 0 until v.length()) {
                val r = findObject(v.opt(i), depth + 1, pred)
                if (r != null) return r
            }
        }
        return null
    }

    private fun jsonLiteralToJson(lit: String): String {
        val out = StringBuilder(lit.length)
        var inStr = false; var esc = false; var i = 0
        while (i < lit.length) {
            val c = lit[i]
            if (inStr) {
                out.append(c)
                if (esc) esc = false else if (c == '\\') esc = true else if (c == '"') inStr = false
                i++; continue
            }
            if (c == '"') { inStr = true; out.append(c); i++; continue }
            val rest = lit.substring(i)
            if (rest.startsWith("new Map(") || rest.startsWith("new Set(")) {
                i += 7
                if (i + 1 < lit.length && lit[i + 1] == ')') { out.append("[]"); i++ }
                i++; continue
            }
            if (c == ')') { i++; continue }
            if (rest.startsWith("undefined")) {
                val prev = if (i > 0) lit[i - 1] else ' '
                val next = if (i + 9 < lit.length) lit[i + 9] else ' '
                val ident = { ch: Char -> ch == '_' || ch == '$' || ch.isLetterOrDigit() }
                if (!ident(prev) && !ident(next)) { out.append("null"); i += 9; continue }
            }
            out.append(c); i++
        }
        return out.toString()
    }

    // ── Bilibili ──
    private var buvid: String? = null
    private fun biliCookie(settings: JSONObject): String {
        val b = buvid ?: try {
            val j = getJson("https://api.bilibili.com/x/frontend/finger/spi", mapOf("Referer" to "https://www.bilibili.com/", "User-Agent" to UA_PC))
            j.optJSONObject("data")?.optString("b_3") ?: ""
        } catch (_: Exception) { "" }
        if (b.isNotEmpty()) buvid = b
        val extra = settings.optString("biliCookie", "").trim()
        return (if (extra.isEmpty()) "" else "$extra; ") + "buvid3=$b; b_nut=0"
    }

    fun biliBvidOf(text: String): String? = Regex("BV[0-9A-Za-z]{10}").find(text)?.value

    fun biliSearch(kw: String, settings: JSONObject): List<JSONObject> {
        val url = "https://api.bilibili.com/x/web-interface/search/type?search_type=video&keyword=${enc(kw)}&page=1&page_size=30&order=totalrank"
        val j = getJson(url, mapOf("Referer" to "https://search.bilibili.com/", "User-Agent" to UA_PC, "Cookie" to biliCookie(settings)))
        if (j.optInt("code", -1) != 0) throw RuntimeException("哔哩哔哩搜索失败（code ${j.optInt("code")}）")
        val list = j.optJSONObject("data")?.optJSONArray("result") ?: JSONArray()
        val out = ArrayList<JSONObject>()
        for (i in 0 until list.length()) {
            val x = list.optJSONObject(i) ?: continue
            if (x.optString("type") != "video") continue
            val bvid = x.optString("bvid")
            var pic = x.optString("pic")
            if (pic.startsWith("//")) pic = "https:$pic"
            out.add(JSONObject()
                .put("site", "哔哩哔哩").put("id", bvid)
                .put("title", stripTags(x.optString("title")))
                .put("author", stripTags(x.optString("author")))
                .put("cover", pic).put("pageUrl", "https://www.bilibili.com/video/$bvid")
                .put("duration", parseDuration(x.opt("duration")))
                .put("plays", wan(num(x.opt("play"))))
                .put("extra", "弹幕 " + wan(num(x.opt("video_review"))))
                .put("desc", stripTags(x.optString("description"))))
        }
        return out
    }

    fun biliDetail(bvid: String, settings: JSONObject): JSONObject {
        val j = getJson("https://api.bilibili.com/x/web-interface/view?bvid=$bvid",
            mapOf("Referer" to "https://www.bilibili.com/", "User-Agent" to UA_PC, "Cookie" to biliCookie(settings)))
        if (j.optInt("code", -1) != 0) throw RuntimeException("获取视频信息失败：" + j.optString("message"))
        val d = j.optJSONObject("data") ?: throw RuntimeException("获取视频信息失败")
        val stat = d.optJSONObject("stat") ?: JSONObject()
        return JSONObject()
            .put("site", "哔哩哔哩").put("id", bvid)
            .put("title", d.optString("title"))
            .put("author", d.optJSONObject("owner")?.optString("name") ?: "")
            .put("cover", d.optString("pic"))
            .put("pageUrl", "https://www.bilibili.com/video/$bvid")
            .put("duration", num(d.opt("duration")))
            .put("plays", wan(num(stat.opt("view"))))
            .put("extra", "弹幕 " + wan(num(stat.opt("danmaku"))))
            .put("desc", d.optString("desc"))
    }

    private val BILI_QN = mapOf(127 to "8K 超清", 126 to "杜比视界", 125 to "HDR 真彩", 120 to "4K 超清",
        116 to "1080P60", 112 to "1080P+", 80 to "1080P", 74 to "720P60", 64 to "720P", 32 to "480P", 16 to "360P")

    fun biliQualities(item: JSONObject, settings: JSONObject): List<JSONObject> {
        val bvid = item.optString("id")
        val ck = biliCookie(settings)
        val vj = getJson("https://api.bilibili.com/x/web-interface/view?bvid=$bvid",
            mapOf("Referer" to "https://www.bilibili.com/", "User-Agent" to UA_PC, "Cookie" to ck))
        val d = vj.optJSONObject("data") ?: throw RuntimeException("获取视频信息失败")
        val cid = d.optLong("cid")
        var chosen: JSONObject? = null
        var chosenQn = 0
        for (qn in intArrayOf(80, 64, 32, 16)) {
            val pj = getJson("https://api.bilibili.com/x/player/playurl?bvid=$bvid&cid=$cid&qn=$qn&fnval=1&fourk=1",
                mapOf("Referer" to "https://www.bilibili.com/", "User-Agent" to UA_PC, "Cookie" to ck))
            val durl = pj.optJSONObject("data")?.optJSONArray("durl")
            if (durl != null && durl.length() > 0) { chosen = pj; chosenQn = qn; break }
        }
        val out = ArrayList<JSONObject>()
        if (chosen != null) {
            val data = chosen.optJSONObject("data") ?: JSONObject()
            val durl = data.optJSONArray("durl") ?: JSONArray()
            val urls = JSONArray(); var size = 0L
            for (i in 0 until durl.length()) {
                val du = durl.optJSONObject(i) ?: continue
                val u = du.optString("url"); if (u.isNotEmpty()) urls.put(u)
                size += num(du.opt("size"))
            }
            val actualQn = data.optInt("quality", chosenQn)
            if (urls.length() > 0) {
                out.add(JSONObject().put("label", "单文件 MP4 " + (BILI_QN[actualQn] ?: BILI_QN[chosenQn] ?: "")).put("kind", "file")
                    .put("urls", urls).put("size", size).put("ext", "mp4").put("height", 0))
            }
        }
        if (out.isEmpty()) throw RuntimeException("没拿到可下载地址（可能需要登录 Cookie）")
        val cover = item.optString("cover")
        if (cover.isNotEmpty()) out.add(JSONObject().put("label", "封面图").put("kind", "image").put("urls", JSONArray().put(cover)).put("ext", "jpg"))
        return out
    }

    // ── Douyin ──
    private var ttwid: String? = null
    private var uifid: String = ""
    private var uifidAt: Long = 0
    private var dyCookieCache: String? = null

    private fun douyinTTWID(): String {
        ttwid?.let { if (it.isNotEmpty()) return it }
        try {
            val body = JSONObject().put("region", "cn").put("aid", 6383).put("needFid", false)
                .put("service", "www.douyin.com").put("cbUrlProtocol", "https")
                .put("union", true).put("migrate_info", JSONObject().put("ticket", "").put("source", "node")).toString()
            val resp = req("https://ttwid.bytedance.com/ttwid/union/register/?aid=6383&service=www.douyin.com", "POST",
                mapOf("Content-Type" to "application/json", "Referer" to "https://www.douyin.com/", "User-Agent" to UA_PC), body)
            for (c in resp.headers["set-cookie"] ?: emptyList()) {
                val m = Regex("ttwid=([^;]+)").find(c)
                if (m != null) { ttwid = m.groupValues[1]; break }
            }
        } catch (_: Exception) {}
        return ttwid ?: ""
    }

    fun douyinCookie(settings: JSONObject): String {
        val extra = settings.optString("douyinCookie", "").trim().trimEnd(';')
        val parts = ArrayList<String>()
        if (extra.isNotEmpty()) parts.add(extra)
        if (cookieGet(extra, "ttwid").isEmpty()) { val t = douyinTTWID(); if (t.isNotEmpty()) parts.add("ttwid=$t") }
        return parts.joinToString("; ")
    }

    private fun douyinUifid(settings: JSONObject): String {
        val raw = settings.optString("douyinCookie", "")
        val existing = cookieGet(raw, "UIFID_TEMP").ifEmpty { cookieGet(raw, "UIFID") }.ifEmpty { cookieGet(raw, "uifid") }
        if (existing.isNotEmpty()) return existing
        if (uifid.isNotEmpty() && System.currentTimeMillis() - uifidAt < 30 * 60 * 1000L) return uifid
        try {
            val ck = douyinCookie(settings)
            val resp = req("https://www.douyin.com/", "GET", mapOf("User-Agent" to UA_PC, "Accept-Language" to "zh-CN,zh;q=0.9", "Cookie" to ck), null, 15000)
            val v = header(resp, "x-tt-trace-host")
            if (v.isNotEmpty()) { uifid = v; uifidAt = System.currentTimeMillis(); return v }
        } catch (_: Exception) {}
        return uifid
    }

    private fun douyinDetail(id: String, settings: JSONObject): JSONObject {
        val u = douyinUifid(settings)
        if (u.isEmpty()) throw RuntimeException("抖音接口缺少 UIFID，请重新登录抖音 Cookie 后再试")
        var ck = douyinCookie(settings)
        if (cookieGet(ck, "passport_csrf_token").isEmpty()) ck += (if (ck.isEmpty()) "" else "; ") + "passport_csrf_token=" + randomHex(16)
        if (cookieGet(ck, "UIFID_TEMP").isEmpty() && cookieGet(ck, "UIFID").isEmpty() && cookieGet(ck, "uifid").isEmpty()) ck += "; uifid=$u"
        val ts = System.currentTimeMillis() / 1000
        val query = JSONObject().put("aweme_id", id).put("aid", "6383").put("uifid", u).put("timestamp", ts)
        val qs = "aweme_id=${enc(id)}&aid=6383&uifid=${enc(u)}&timestamp=$ts"
        val sig = md5("${u}_${ts}_${SECSALT}_$qs")
        val j = getJson("https://www.douyin.com/aweme/v1/web/aweme/detail/?$qs&x-secsdk-web-signature=$sig",
            mapOf("Referer" to "https://www.douyin.com/", "User-Agent" to UA_PC, "Cookie" to ck))
        return j.optJSONObject("aweme_detail") ?: run {
            val reason = j.optJSONObject("filter_detail")?.optString("filter_reason") ?: ""
            throw RuntimeException("抖音没有返回作品数据" + if (reason.isNotEmpty()) "（$reason，可能需要重新登录 Cookie）" else "（可能需要重新登录 Cookie）")
        }
    }

    private fun noWatermark(u: String): String = u.replace("playwm", "play").replace("watermark=1", "watermark=0")

    private fun douyinIdOf(text: String): String? {
        Regex("(?:video|note|slides|shipin)/(\\d{8,25})").find(text)?.let { return it.groupValues[1] }
        Regex("[?&](?:modal_id|aweme_id|vid)=(\\d{8,25})").find(text)?.let { return it.groupValues[1] }
        if (Regex("^\\d{15,25}$").matches(text.trim())) return text.trim()
        return null
    }

    private fun douyinResolveId(text: String): String? {
        douyinIdOf(text)?.let { return it }
        if (text.contains("douyin.com")) {
            val m = Regex("(https?://[^\\s，,]+)").find(text)
            val real = req(m?.groupValues?.get(1) ?: text, "GET", mapOf("User-Agent" to UA_MOBILE), null, 20000, true).url
            return Regex("(?:video|note|slides|shipin)/(\\d{8,25})").find(real)?.groupValues?.get(1)
                ?: Regex("[?&](?:modal_id|aweme_id|vid)=(\\d{8,25})").find(real)?.groupValues?.get(1)
        }
        return null
    }

    fun douyinResolve(text: String, settings: JSONObject): JSONObject {
        val id = douyinResolveId(text) ?: throw RuntimeException("没能从这段内容里找到抖音视频 ID")
        val a = douyinDetail(id, settings)
        val video = a.optJSONObject("video") ?: JSONObject()
        val author = a.optJSONObject("author") ?: JSONObject()
        val stat = a.optJSONObject("statistics") ?: JSONObject()
        val cover = video.optJSONObject("cover")?.optJSONArray("url_list")?.optString(0)
            ?: video.optJSONObject("origin_cover")?.optJSONArray("url_list")?.optString(0) ?: ""
        return JSONObject().put("site", "抖音").put("id", id)
            .put("title", a.optString("desc").trim().ifEmpty { "抖音作品 $id" })
            .put("author", author.optString("nickname")).put("cover", cover)
            .put("pageUrl", "https://www.douyin.com/video/$id")
            .put("duration", num(video.opt("duration")).let { if (it > 0) it / 1000 else -1 })
            .put("plays", wan(num(stat.opt("play_count"))))
            .put("extra", "点赞 " + wan(num(stat.opt("digg_count"))))
            .put("desc", a.optString("desc"))
    }

    fun douyinQualities(item: JSONObject, settings: JSONObject): List<JSONObject> {
        val a = douyinDetail(item.optString("id"), settings)
        val out = ArrayList<JSONObject>(); val seen = HashSet<String>()
        val video = a.optJSONObject("video") ?: JSONObject()
        val bitrates = ArrayList<JSONObject>()
        val arr = video.optJSONArray("bit_rate") ?: JSONArray()
        for (i in 0 until arr.length()) arr.optJSONObject(i)?.let { bitrates.add(it) }
        fun gearHeight(b: JSONObject): Long {
            val h = num(b.opt("height")); if (h > 0) return h
            return Regex("(\\d{3,4})").find(b.optString("gear_name"))?.groupValues?.get(1)?.toLongOrNull() ?: 0L
        }
        bitrates.sortWith(compareByDescending<JSONObject> { gearHeight(it) }.thenByDescending { num(it.optJSONObject("play_addr")?.opt("data_size")) })
        for (b in bitrates) {
            val addr = b.optJSONObject("play_addr") ?: JSONObject()
            val u = addr.optJSONArray("url_list")?.optString(0) ?: ""
            if (u.isEmpty() || !seen.add(u)) continue
            val h = gearHeight(b)
            val label = if (h > 0) "${h}P" else if (b.optString("gear_name").isNotEmpty()) "自适应" else "视频"
            out.add(JSONObject().put("label", label).put("kind", "file").put("urls", JSONArray().put(noWatermark(u)))
                .put("size", num(addr.opt("data_size"))).put("height", h).put("ext", "mp4"))
        }
        if (out.isEmpty()) {
            val u = video.optJSONObject("play_addr")?.optJSONArray("url_list")?.optString(0) ?: ""
            if (u.isNotEmpty()) out.add(JSONObject().put("label", "视频").put("kind", "file").put("urls", JSONArray().put(noWatermark(u))).put("size", num(video.optJSONObject("play_addr")?.opt("data_size"))).put("ext", "mp4"))
        }
        val imgs = a.optJSONArray("images") ?: JSONArray()
        if (imgs.length() > 0) {
            val urls = JSONArray()
            for (i in 0 until imgs.length()) imgs.optJSONObject(i)?.optJSONArray("url_list")?.optString(0)?.let { if (it.isNotEmpty()) urls.put(it) }
            if (urls.length() > 0) out.add(JSONObject().put("label", "图集 ×${urls.length()}").put("kind", "image").put("urls", urls).put("ext", "jpg"))
        }
        val cover = item.optString("cover"); if (cover.isNotEmpty()) out.add(JSONObject().put("label", "封面图").put("kind", "image").put("urls", JSONArray().put(cover)).put("ext", "jpg"))
        if (out.isEmpty()) throw RuntimeException("这个抖音作品没有可下载的地址")
        return out
    }

    private fun randomToken(n: Int, alphabet: String = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789"): String {
        val sb = StringBuilder(); val r = SecureRandom()
        repeat(n) { sb.append(alphabet[r.nextInt(alphabet.length)]) }
        return sb.toString()
    }

    fun douyinSearch(kw: String, settings: JSONObject): List<JSONObject> {
        val rawUser = settings.optString("douyinCookie", "").trim()
        if (rawUser.isEmpty() || (cookieGet(rawUser, "sessionid").isEmpty() && cookieGet(rawUser, "sessionid_ss").isEmpty())) {
            throw RuntimeException("搜索需要登录：请在「我的 → 抖音 Cookie」里重新登录获取完整 Cookie")
        }
        val cookie = douyinCookie(settings)
        val webid = randomToken(19, "0123456789abcdef")
        val msToken = randomToken(126) + "=="
        val params = LinkedHashMap<String, String>()
        params["device_platform"] = "webapp"; params["aid"] = "6383"; params["channel"] = "channel_pc_web"
        params["publish_video_strategy_type"] = "2"; params["update_version_code"] = "170400"
        params["pc_client_type"] = "1"; params["version_code"] = "170400"; params["version_name"] = "17.4.0"
        params["cookie_enabled"] = "true"; params["screen_width"] = "2560"; params["screen_height"] = "1440"
        params["browser_language"] = "zh-CN"; params["browser_platform"] = "Win32"; params["browser_name"] = "Chrome"
        params["browser_version"] = "131.0.0.0"; params["browser_online"] = "true"; params["engine_name"] = "Blink"
        params["engine_version"] = "131.0.0.0"; params["os_name"] = "Windows"; params["os_version"] = "10"
        params["cpu_core_num"] = "8"; params["device_memory"] = "8"; params["platform"] = "PC"
        params["downlink"] = "4.45"; params["effective_type"] = "4g"; params["round_trip_time"] = "100"
        params["keyword"] = kw; params["offset"] = "0"; params["search_channel"] = "aweme_general"
        params["sort_type"] = "0"; params["publish_time"] = "0"; params["count"] = "20"
        params["enable_history"] = "1"; params["search_source"] = "tab_search"
        params["query_correct_type"] = "1"; params["is_filter_search"] = "0"
        params["from_group_id"] = "7378810571505847586"; params["need_filter_settings"] = "1"
        params["list_type"] = "multi"; params["webid"] = webid; params["msToken"] = msToken
        val qs = params.entries.joinToString("&") { "${enc(it.key)}=${enc(it.value)}" }
        val ck = cookie + "; msToken=$msToken"
        val j = getJson("https://www.douyin.com/aweme/v1/web/general/search/single/?$qs",
            mapOf("User-Agent" to UA_PC, "Accept-Language" to "zh-CN,zh;q=0.9",
                "Referer" to "https://www.douyin.com/search/" + enc(kw), "Cookie" to ck))
        val status = j.optInt("status_code", -1)
        if (status == 2483 || status == 8 || status == 2484) throw RuntimeException("搜索需要登录：请在「我的 → 抖音 Cookie」里重新登录获取完整 Cookie")
        if (status != 0) throw RuntimeException("抖音搜索失败：" + j.optString("status_msg", "code $status"))
        val list = j.optJSONArray("data") ?: JSONArray()
        val out = ArrayList<JSONObject>()
        for (i in 0 until list.length()) {
            val entry = list.optJSONObject(i) ?: continue
            val a = entry.optJSONObject("aweme_info") ?: entry.optJSONArray("aweme_list")?.optJSONObject(0) ?: continue
            val id = a.optString("aweme_id"); if (id.isEmpty()) continue
            val video = a.optJSONObject("video") ?: JSONObject()
            val cover = video.optJSONObject("cover")?.optJSONArray("url_list")?.optString(0)
                ?: video.optJSONObject("origin_cover")?.optJSONArray("url_list")?.optString(0) ?: ""
            val author = a.optJSONObject("author") ?: JSONObject()
            val stat = a.optJSONObject("statistics") ?: JSONObject()
            out.add(JSONObject().put("site", "抖音").put("id", id)
                .put("title", a.optString("desc").trim().ifEmpty { "抖音视频 $id" })
                .put("author", author.optString("nickname")).put("cover", cover)
                .put("pageUrl", "https://www.douyin.com/video/$id")
                .put("duration", num(video.opt("duration")).let { if (it > 0) it / 1000 else -1 })
                .put("plays", wan(num(stat.opt("play_count"))))
                .put("extra", "点赞 " + wan(num(stat.opt("digg_count"))))
                .put("desc", a.optString("desc")))
        }
        return out
    }

    // ── Kuaishou ──
    fun kuaishouLooksLike(text: String): Boolean { val l = text.lowercase(); return listOf("kuaishou.com", "v.kuaishou.com", "chenzhongtech.com", "gifshow.com").any { l.contains(it) } }

    private fun kuaishouIdOf(text: String): String? {
        Regex("(?:short-video|photo)/([0-9A-Za-z]{8,32})").find(text)?.let { return it.groupValues[1] }
        Regex("photoId=([0-9A-Za-z]{8,32})").find(text)?.let { return it.groupValues[1] }
        if (text.contains("kuaishou.com")) {
            val m = Regex("(https?://[^\\s，,]+)").find(text)
            val real = req(m?.groupValues?.get(1) ?: text, "GET", mapOf("User-Agent" to UA_MOBILE), null, 20000, true).url
            Regex("(?:short-video|photo)/([0-9A-Za-z]{8,32})").find(real)?.let { return it.groupValues[1] }
        }
        return null
    }

    private fun kuaishouFetch(id: String): JSONObject {
        val html = req("https://www.kuaishou.com/short-video/$id", "GET", mapOf("Referer" to "https://www.kuaishou.com/", "User-Agent" to UA_MOBILE)).text
        val i = html.indexOf("window.INIT_STATE"); if (i < 0) throw RuntimeException("快手页面结构变了，没找到作品数据")
        val brace = html.indexOf('{', i); val js = sliceJSON(html, brace)
        if (js.isEmpty()) throw RuntimeException("快手数据不完整")
        val j = JSONObject(js)
        return findObject(j, 0) { m -> (m.optJSONArray("mainMvUrls") != null) || (m.has("caption") && m.has("photoId")) }
            ?: throw RuntimeException("快手没返回作品数据（作品可能已删除或需要登录）")
    }

    private fun kuaishouImages(p: JSONObject): List<String> {
        val out = LinkedHashSet<String>()
        fun isImg(u: String) = Regex("\\.(jpg|jpeg|png|webp)([?#].*)?$", RegexOption.IGNORE_CASE).containsMatchIn(u)
        fun walk(v: Any?, depth: Int) {
            if (depth > 6 || v == null || v == JSONObject.NULL || out.size > 80) return
            if (v is JSONArray) {
                for (i in 0 until v.length()) {
                    val e = v.opt(i)
                    if (e is String && e.startsWith("http") && isImg(e)) { out.add(e); continue }
                    if (e is JSONObject) {
                        val u = e.optString("url").ifEmpty { e.optString("cdnUrl") }
                        if (u.isNotEmpty() && isImg(u)) { out.add(u); continue }
                    }
                    walk(e, depth + 1)
                }
            } else if (v is JSONObject) {
                for (k in v.keys()) {
                    val lk = k.lowercase(); if (!lk.contains("image") && !lk.contains("pic")) continue
                    walk(v.opt(k), depth + 1)
                }
            }
        }
        walk(p, 0)
        return out.toList()
    }

    private fun kuaishouFirst(p: JSONObject, key: String): String {
        val arr = p.optJSONArray(key) ?: return ""
        if (arr.length() == 0) return ""
        val first = arr.opt(0)
        return if (first is String) first else (first as? JSONObject)?.optString("url") ?: ""
    }

    fun kuaishouResolve(text: String): JSONObject {
        val id = kuaishouIdOf(text) ?: throw RuntimeException("没能从这段内容里找到快手作品 ID")
        val p = kuaishouFetch(id)
        val imgs = kuaishouImages(p)
        return JSONObject().put("site", "快手").put("id", id)
            .put("title", p.optString("caption").trim().ifEmpty { "快手作品 $id" })
            .put("author", p.optString("userName")).put("pageUrl", "https://www.kuaishou.com/short-video/$id")
            .put("cover", kuaishouFirst(p, "coverUrls").ifEmpty { kuaishouFirst(p, "webpCoverUrls") })
            .put("duration", num(p.opt("duration")).let { if (it > 0) it / 1000 else -1 })
            .put("plays", wan(num(p.opt("viewCount"))))
            .put("extra", if (imgs.size > 1) "图文 ×${imgs.size}" else "点赞 " + wan(num(p.opt("likeCount"))))
            .put("desc", p.optString("caption"))
    }

    fun kuaishouQualities(item: JSONObject): List<JSONObject> {
        val p = kuaishouFetch(item.optString("id")); val out = ArrayList<JSONObject>(); val seen = HashSet<String>()
        val urls = JSONArray()
        val mv = p.optJSONArray("mainMvUrls") ?: JSONArray()
        for (i in 0 until mv.length()) { val u = mv.optJSONObject(i)?.optString("url") ?: ""; if (u.isNotEmpty() && seen.add(u)) urls.put(u) }
        if (urls.length() > 0) out.add(JSONObject().put("label", "原画 MP4").put("kind", "file").put("urls", urls).put("height", num(p.opt("height"))).put("ext", "mp4"))
        val sets = p.optJSONObject("manifest")?.optJSONArray("adaptationSet") ?: JSONArray()
        for (i in 0 until sets.length()) {
            val reps = sets.optJSONObject(i)?.optJSONArray("representation") ?: JSONArray()
            for (j in 0 until reps.length()) {
                val rep = reps.optJSONObject(j) ?: continue; val u = rep.optString("url")
                if (u.isEmpty() || u.contains(".m3u8") || !seen.add(u)) continue
                val br = num(rep.opt("maxBitrate"))
                out.add(JSONObject().put("label", "MP4" + if (br > 0) " · ${br / 1000} Mbps" else "").put("kind", "file").put("urls", JSONArray().put(u)).put("ext", "mp4"))
            }
        }
        val imgs = kuaishouImages(p)
        if (imgs.size > 1) out.add(JSONObject().put("label", "图集 ×${imgs.size}").put("kind", "image").put("urls", JSONArray(imgs.take(60))).put("ext", "jpg"))
        val cover = item.optString("cover"); if (cover.isNotEmpty()) out.add(JSONObject().put("label", "封面图").put("kind", "image").put("urls", JSONArray().put(cover)).put("ext", "jpg"))
        if (out.isEmpty()) throw RuntimeException("这个快手作品没有可下载的地址")
        return out
    }

    // ── Xiaohongshu ──
    fun xhsLooksLike(text: String): Boolean { val l = text.lowercase(); return listOf("xiaohongshu.com", "xhslink.com", "xhslink.cn", "xhscdn.com", "rednote.com").any { l.contains(it) } }

    private fun xhsIdOf(text: String): String? {
        Regex("(?:explore|discovery/item|item)/([0-9a-fA-F]{16,32})").find(text)?.let { return it.groupValues[1] }
        val raw = text
        if (listOf("xhslink.com", "xhslink.cn", "xiaohongshu.com", "rednote.com").any { raw.contains(it) }) {
            val m = Regex("(https?://[^\\s，,]+)").find(raw)
            val real = req(m?.groupValues?.get(1) ?: raw, "GET", mapOf("User-Agent" to UA_MOBILE), null, 20000, true).url
            Regex("(?:explore|discovery/item|item)/([0-9a-fA-F]{16,32})").find(real)?.let { return it.groupValues[1] }
        }
        return null
    }

    private fun xhsFullUrl(text: String, id: String): String {
        val m = Regex("(https?://[^\\s，,]+)").find(text)
        var u = m?.groupValues?.get(1) ?: ""
        if (Regex("(xhslink\\.com|xhslink\\.cn)").containsMatchIn(u)) {
            try { u = req(u, "GET", mapOf("User-Agent" to UA_MOBILE), null, 20000, true).url } catch (_: Exception) {}
        }
        return if (u.isNotEmpty() && Regex("(xiaohongshu\\.com|rednote\\.com)").containsMatchIn(u) && !Regex("(xhslink\\.com|xhslink\\.cn)").containsMatchIn(u)) u else "https://www.xiaohongshu.com/explore/$id"
    }

    private fun xhsFetch(text: String, id: String, settings: JSONObject): JSONObject {
        val url = xhsFullUrl(text, id)
        val html = req(url, "GET", mapOf("Referer" to "https://www.xiaohongshu.com/", "User-Agent" to UA_MOBILE,
            "Cookie" to settings.optString("xhsCookie", "")), null, 30000, true).text
        val i = html.indexOf("__INITIAL_STATE__"); if (i < 0) throw RuntimeException("小红书页面没有返回数据（需要填小红书 Cookie，或链接已失效）")
        val brace = html.indexOf('{', i); val js = sliceJSON(html, brace)
        if (js.isEmpty()) throw RuntimeException("小红书数据不完整")
        var j: JSONObject? = try { JSONObject(js) } catch (_: Exception) { null }
        if (j == null) {
            try { j = JSONObject(jsonLiteralToJson(js)) } catch (_: Exception) { throw RuntimeException("小红书页面数据解析失败（页面结构可能又变了）") }
        }
        val map = j?.optJSONObject("note")?.optJSONObject("noteDetailMap")
        if (map != null) { for (k in map.keys()) { val nn = map.optJSONObject(k)?.optJSONObject("note"); if (nn != null) return nn } }
        val fb = findObject(j, 0) { m -> m.optJSONArray("imageList") != null && m.has("title") && m.has("noteId") }
        if (fb != null) return fb
        throw RuntimeException("小红书没有返回笔记数据（需要登录 Cookie）")
    }

    private fun xhsImage(img: JSONObject?, orig: Boolean): String {
        if (img == null) return ""
        if (orig) {
            val info = img.optJSONArray("infoList")
            if (info != null && info.length() > 0) {
                for (i in 0 until info.length()) {
                    val it = info.optJSONObject(i) ?: continue
                    if (it.optString("url").isNotEmpty() && (!it.has("imageScene") || it.optString("imageScene") == "WB_DFT")) return it.optString("url")
                }
                info.optJSONObject(info.length() - 1)?.optString("url")?.let { if (it.isNotEmpty()) return it }
            }
        }
        return img.optString("urlDefault").ifEmpty { img.optString("urlPre") }.ifEmpty { img.optString("url") }
    }

    private fun xhsToItem(nn: JSONObject, id: String): JSONObject {
        var title = nn.optString("title").trim(); val desc = nn.optString("desc")
        if (title.isEmpty()) title = desc.take(40)
        val imgs = nn.optJSONArray("imageList") ?: JSONArray()
        var extra = if (nn.has("video") && !nn.isNull("video")) "视频" else "图文"
        if (imgs.length() > 1) extra += " ×${imgs.length()}"
        val user = nn.optJSONObject("user") ?: JSONObject()
        return JSONObject().put("site", "小红书").put("id", id).put("title", title.ifEmpty { "小红书笔记 $id" })
            .put("author", user.optString("nickname"))
            .put("pageUrl", "https://www.xiaohongshu.com/explore/$id")
            .put("cover", if (imgs.length() > 0) xhsImage(imgs.optJSONObject(0), false) else "")
            .put("duration", -1).put("plays", wan(num(nn.optJSONObject("interactInfo")?.opt("likedCount"))))
            .put("extra", extra).put("desc", desc)
    }

    fun xhsSearch(kw: String): List<JSONObject> {
        val seed = System.currentTimeMillis().toString(36) + (100000..999999).random().toString(36)
        val body = JSONObject().put("keyword", kw).put("page", 1).put("pageSize", 20)
            .put("scene", "ecology").put("source", "ecology").put("searchId", seed).put("requestId", seed)
            .put("pagePos", 0).put("sessionId", (100..999).random().toString(36)).put("xhsBrowserChannel", "default")
        val headers = mapOf("User-Agent" to UA_PC, "Accept" to "application/json, text/plain, */*",
            "Content-Type" to "application/json;charset=UTF-8", "uuid" to "000000", "Referer" to "https://www.xiaohongshu.com/")
        val j = postJson("https://bws.xiaohongshu.com/api/growth/browser/search/result", body.toString(), headers)
        if (!j.optBoolean("success", false)) throw RuntimeException("小红书搜索失败：" + j.optString("msg", "code " + j.optInt("code")))
        val items = j.optJSONObject("data")?.optJSONArray("items") ?: JSONArray()
        val out = ArrayList<JSONObject>()
        for (i in 0 until items.length()) {
            val note = items.optJSONObject(i)?.optJSONObject("note") ?: continue
            val encId = note.optString("id"); if (encId.isEmpty()) continue
            val dec = try {
                val dr = postJson("https://bws.xiaohongshu.com/api/growth/resource/decrypt",
                    JSONObject().put("resourceId", encId).put("resourceType", 1).toString(), headers)
                dr.optJSONObject("data")?.optString("resourceId") ?: ""
            } catch (_: Exception) { "" }
            if (dec.isEmpty()) continue
            val imgs = note.optJSONArray("imagesList") ?: JSONArray()
            val cover = if (imgs.length() > 0) { val im = imgs.optJSONObject(0); im?.optString("urlSizeLarge")?.ifEmpty { im.optString("url") } ?: "" } else ""
            val desc = note.optString("desc")
            var title = note.optString("title").trim(); if (title.isEmpty()) title = desc.trim().take(40); if (title.isEmpty()) title = "小红书笔记 $dec"
            out.add(JSONObject().put("site", "小红书").put("id", dec).put("title", title)
                .put("author", note.optJSONObject("user")?.optString("nickname") ?: "")
                .put("cover", cover).put("pageUrl", "https://www.xiaohongshu.com/explore/$dec")
                .put("duration", -1).put("plays", if (note.optString("likedCount").isNotEmpty()) "点赞 " + note.optString("likedCount") else "")
                .put("extra", if (note.optString("type") == "video") "视频" else "图文").put("desc", desc))
        }
        return out
    }

    fun xhsResolve(text: String, settings: JSONObject): JSONObject {
        val id = xhsIdOf(text) ?: throw RuntimeException("没能从这段内容里找到小红书笔记 ID")
        return xhsToItem(xhsFetch(text, id, settings), id)
    }

    fun xhsQualities(item: JSONObject, settings: JSONObject): List<JSONObject> {
        val nn = xhsFetch(item.optString("pageUrl"), item.optString("id"), settings)
        val out = ArrayList<JSONObject>(); val seen = HashSet<String>()
        val video = nn.optJSONObject("video")
        if (video != null) {
            val stream = video.optJSONObject("media")?.optJSONObject("stream") ?: JSONObject()
            for (codec in listOf("h264", "EF4", "h265", "av1")) {
                val arr = stream.optJSONArray(codec) ?: continue
                for (i in 0 until arr.length()) {
                    val e = arr.optJSONObject(i) ?: continue
                    val u = e.optString("masterUrl").ifEmpty { e.optJSONArray("backupUrls")?.optString(0) ?: "" }
                    if (u.isEmpty() || !seen.add(u)) continue
                    val q = e.optString("qualityTypeOrDesc")
                    out.add(JSONObject().put("label", "视频 · $codec" + if (q.isNotEmpty()) " $q" else "").put("kind", "file").put("urls", JSONArray().put(u)).put("ext", "mp4"))
                }
            }
        }
        val pics = JSONArray()
        val imgs = nn.optJSONArray("imageList") ?: JSONArray()
        for (i in 0 until imgs.length()) { val u = xhsImage(imgs.optJSONObject(i), true); if (u.isNotEmpty() && seen.add(u)) pics.put(u) }
        if (pics.length() > 0) out.add(JSONObject().put("label", "图片 ×${pics.length()}（原图）").put("kind", "image").put("urls", pics).put("ext", "jpg"))
        if (out.isEmpty()) throw RuntimeException("这篇笔记没有可下载的内容（可能需要登录 Cookie）")
        return out
    }

    // ── 入口 ──
    fun resolveText(text: String, settings: JSONObject): JSONObject {
        val t = text.trim(); if (t.isEmpty()) throw RuntimeException("请输入链接或关键词")
        biliBvidOf(t)?.let { return biliDetail(it, settings) }
        if (kuaishouLooksLike(t)) return kuaishouResolve(t)
        if (xhsLooksLike(t)) return xhsResolve(t, settings)
        if (t.contains("douyin.com") || t.contains("iesdouyin.com") || t.contains("抖音")) return douyinResolve(t, settings)
        throw RuntimeException("Android 核心版暂时只支持 B 站 / 抖音 / 快手 / 小红书链接")
    }

    fun qualitiesFor(item: JSONObject, settings: JSONObject): List<JSONObject> {
        return when (item.optString("site")) {
            "哔哩哔哩" -> biliQualities(item, settings)
            "抖音" -> douyinQualities(item, settings)
            "快手" -> kuaishouQualities(item)
            "小红书" -> xhsQualities(item, settings)
            else -> throw RuntimeException("Android 核心版暂不支持这个平台")
        }
    }

    fun refererForUrl(u: String): String {
        return try { val x = java.net.URL(u); x.protocol + "://" + x.host + "/" } catch (_: Exception) { "" }
    }

    fun refererFor(site: String, pageUrl: String = ""): String = when (site) {
        "哔哩哔哩" -> "https://www.bilibili.com/"
        "抖音" -> "https://www.douyin.com/"
        "快手" -> "https://www.kuaishou.com/"
        "小红书" -> "https://www.xiaohongshu.com/"
        else -> pageUrl
    }

    fun cookieFor(site: String, settings: JSONObject): String = when (site) {
        "哔哩哔哩" -> biliCookie(settings)
        "抖音" -> douyinCookie(settings)
        "小红书" -> settings.optString("xhsCookie", "")
        else -> ""
    }
}
