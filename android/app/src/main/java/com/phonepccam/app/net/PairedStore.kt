package com.phonepccam.app.net

import android.content.Context

/** PCs this phone has paired with, by certificate fingerprint. */
class PairedStore(context: Context) {
    private val prefs = context.getSharedPreferences("paired_pcs", Context.MODE_PRIVATE)

    fun contains(fingerprint: String): Boolean = prefs.contains(KEY + fingerprint)
    fun add(fingerprint: String, name: String) = prefs.edit().putString(KEY + fingerprint, name).apply()
    fun remove(fingerprint: String) = prefs.edit().remove(KEY + fingerprint).apply()
    fun clear() = prefs.edit().clear().apply()
    fun all(): Map<String, String> =
        prefs.all.filterKeys { it.startsWith(KEY) }.mapKeys { it.key.removePrefix(KEY) }.mapValues { it.value.toString() }

    private companion object {
        const val KEY = "pc_"
    }
}
