package com.videohub.android

import android.app.Activity
import android.app.Dialog
import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.os.Environment
import android.view.Gravity
import android.view.ViewGroup
import android.webkit.CookieManager
import android.webkit.JavascriptInterface
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Button
import android.widget.LinearLayout
import android.widget.TextView
import android.widget.Toast
import org.json.JSONObject
import java.io.File

class MainActivity : Activity() {
    private lateinit var webView: WebView
    private lateinit var settings: SettingsStore
    private lateinit var history: HistoryStore
    private lateinit var dm: DownloadManager
    private lateinit var server: LocalServer
    private var port = 0

    inner class AndroidLoginBridge {
        @JavascriptInterface
        fun open(platform: String) { runOnUiThread { showLogin(platform) } }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val saveDir = (getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS) ?: File(filesDir, "downloads")).apply { mkdirs() }
        settings = SettingsStore(this, saveDir.absolutePath)
        history = HistoryStore(this)
        dm = DownloadManager(settings, history)
        server = LocalServer(this, assets, settings, history, dm)
        port = server.start()
        CookieManager.getInstance().setAcceptCookie(true)
        webView = WebView(this)
        val wc = CookieManager.getInstance(); wc.setAcceptThirdPartyCookies(webView, true)
        webView.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            databaseEnabled = true
            allowFileAccess = true
            allowContentAccess = true
            mediaPlaybackRequiresUserGesture = false
            mixedContentMode = WebSettings.MIXED_CONTENT_ALWAYS_ALLOW
            useWideViewPort = true
            loadWithOverviewMode = true
            textZoom = 100
            builtInZoomControls = false
            displayZoomControls = false
            setSupportMultipleWindows(false)
        }
        webView.setBackgroundColor(0xFFFFFFFF.toInt())
        webView.webChromeClient = WebChromeClient()
        webView.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(view: WebView?, request: WebResourceRequest?): Boolean {
                val uri = request?.url ?: return false
                val u = uri.toString()
                if (u.startsWith("http://127.0.0.1:$port") || u.startsWith("file:")) return false
                try {
                    startActivity(Intent(Intent.ACTION_VIEW, uri).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
                } catch (_: Exception) {}
                return true
            }
        }
        webView.addJavascriptInterface(AndroidLoginBridge(), "AndroidLogin")
        setContentView(webView)
        webView.loadUrl("http://127.0.0.1:$port/")
    }

    override fun onBackPressed() {
        if (::webView.isInitialized && webView.canGoBack()) webView.goBack() else super.onBackPressed()
    }

    override fun onDestroy() {
        try { server.stop() } catch (_: Exception) {}
        try { webView.destroy() } catch (_: Exception) {}
        super.onDestroy()
    }

    private fun showLogin(platform: String) {
        val url = when (platform) {
            "bili" -> "https://passport.bilibili.com/login"
            "douyin" -> "https://www.douyin.com/"
            "xhs" -> "https://www.xiaohongshu.com/"
            else -> return
        }
        val dialog = Dialog(this)
        val root = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; layoutParams = ViewGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT) }
        val bar = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL; gravity = Gravity.CENTER_VERTICAL; setPadding(16, 8, 8, 8) }
        val title = TextView(this).apply { text = "登录后点右侧保存 Cookie"; layoutParams = LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f) }
        val save = Button(this).apply { text = "完成并保存" }
        val close = Button(this).apply { text = "关闭" }
        bar.addView(title); bar.addView(save); bar.addView(close); root.addView(bar)
        val lw = WebView(this)
        lw.settings.javaScriptEnabled = true; lw.settings.domStorageEnabled = true
        lw.settings.mediaPlaybackRequiresUserGesture = false
        lw.webChromeClient = WebChromeClient()
        lw.webViewClient = WebViewClient()
        CookieManager.getInstance().setAcceptThirdPartyCookies(lw, true)
        root.addView(lw, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f))
        dialog.setContentView(root)
        dialog.window?.setLayout(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT)
        close.setOnClickListener { dialog.dismiss() }
        save.setOnClickListener {
            val domain = when (platform) { "bili" -> "https://www.bilibili.com/"; "douyin" -> "https://www.douyin.com/"; else -> "https://www.xiaohongshu.com/" }
            val cookie = CookieManager.getInstance().getCookie(domain) ?: ""
            if (cookie.isBlank()) { Toast.makeText(this, "没有读取到 Cookie，请先登录再保存", Toast.LENGTH_LONG).show(); return@setOnClickListener }
            val taId = when (platform) { "bili" -> "sBili"; "douyin" -> "sDy"; else -> "sXhs" }
            val js = "(function(){var t=document.getElementById('$taId');if(t){t.value=${JSONObject.quote(cookie)};}var b=document.getElementById('okS');if(b){b.click();}})()"
            webView.evaluateJavascript(js, null)
            Toast.makeText(this, "Cookie 已填入并保存", Toast.LENGTH_SHORT).show()
            dialog.dismiss()
        }
        dialog.setOnDismissListener { try { lw.destroy() } catch (_: Exception) {} }
        dialog.show()
        lw.loadUrl(url)
    }
}
