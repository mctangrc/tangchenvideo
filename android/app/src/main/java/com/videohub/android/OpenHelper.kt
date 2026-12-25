package com.videohub.android

import android.content.Context
import android.content.Intent
import android.net.Uri
import android.webkit.MimeTypeMap
import android.widget.Toast
import java.io.File

object OpenHelper {
    const val AUTHORITY = "com.videohub.android.files"

    fun open(context: Context, path: String) {
        if (path.isBlank()) return
        val f = File(path)
        if (!f.exists()) { Toast.makeText(context, "文件不存在：$path", Toast.LENGTH_SHORT).show(); return }
        if (f.isDirectory) { Toast.makeText(context, "保存在：$path", Toast.LENGTH_LONG).show(); return }
        try {
            val uri = Uri.Builder().scheme("content").authority(AUTHORITY).path("file")
                .appendQueryParameter("p", f.absolutePath).build()
            val mime = MimeTypeMap.getSingleton().getMimeTypeFromExtension(f.extension.lowercase()) ?: "application/octet-stream"
            val i = Intent(Intent.ACTION_VIEW).setDataAndType(uri, mime)
                .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK)
            context.startActivity(i)
        } catch (e: Exception) {
            Toast.makeText(context, "没有能打开这个文件的应用", Toast.LENGTH_SHORT).show()
        }
    }
}
