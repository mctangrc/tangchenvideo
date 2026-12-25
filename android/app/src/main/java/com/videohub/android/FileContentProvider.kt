package com.videohub.android

import android.content.ContentProvider
import android.content.ContentValues
import android.database.Cursor
import android.database.MatrixCursor
import android.net.Uri
import android.os.ParcelFileDescriptor
import android.provider.OpenableColumns
import android.webkit.MimeTypeMap
import java.io.File

class FileContentProvider : ContentProvider() {
    override fun onCreate(): Boolean = true
    override fun query(uri: Uri, projection: Array<out String>?, selection: String?, selectionArgs: Array<out String>?, sortOrder: String?): Cursor? {
        val f = File(uri.getQueryParameter("p") ?: return null)
        if (!f.exists()) return null
        val cols = projection ?: arrayOf(OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE)
        val m = MatrixCursor(cols)
        val row = Array<Any?>(cols.size) { null }
        for ((i, c) in cols.withIndex()) {
            when (c) {
                OpenableColumns.DISPLAY_NAME -> row[i] = f.name
                OpenableColumns.SIZE -> row[i] = f.length()
            }
        }
        m.addRow(row)
        return m
    }
    override fun getType(uri: Uri): String {
        val f = File(uri.getQueryParameter("p") ?: "")
        val ext = f.extension.lowercase()
        return MimeTypeMap.getSingleton().getMimeTypeFromExtension(ext) ?: "application/octet-stream"
    }
    override fun openFile(uri: Uri, mode: String): ParcelFileDescriptor {
        val f = File(uri.getQueryParameter("p") ?: throw java.io.FileNotFoundException())
        return ParcelFileDescriptor.open(f, ParcelFileDescriptor.MODE_READ_ONLY)
    }
    override fun insert(uri: Uri, values: ContentValues?): Uri? = null
    override fun delete(uri: Uri, selection: String?, selectionArgs: Array<out String>?): Int = 0
    override fun update(uri: Uri, values: ContentValues?, selection: String?, selectionArgs: Array<out String>?): Int = 0
}
