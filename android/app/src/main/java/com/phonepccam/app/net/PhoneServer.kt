package com.phonepccam.app.net

import android.content.Context
import android.os.Build
import android.os.Environment
import android.provider.Settings
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import org.json.JSONObject
import java.io.BufferedInputStream
import java.io.DataInputStream
import java.net.InetSocketAddress
import java.net.NetworkInterface
import java.security.cert.X509Certificate
import javax.net.ssl.SSLServerSocket
import javax.net.ssl.SSLSocket

data class ServerUi(
    val listening: Boolean = false,
    val addresses: List<String> = emptyList(),
    val pairingCode: String? = null,
    val pairingExpiresAt: Long = 0,
    val connectedPc: String? = null,
    val error: String? = null,
)

/**
 * TLS server the PC connects to. A PC may connect only if its certificate is paired,
 * or while pairing mode is on and it proves it knows the one-time code.
 */
class PhoneServer(private val context: Context) {
    var ui by mutableStateOf(ServerUi())
        private set

    private val identity = Identity()
    private val store = PairedStore(context)
    private val lock = Any()
    private var code: String? = null
    private var codeExpiresAt = 0L
    private var failedAttempts = 0
    private var active: SSLSocket? = null
    @Volatile private var started = false

    val deviceName: String
        get() = Settings.Global.getString(context.contentResolver, "device_name") ?: Build.MODEL

    fun start() {
        if (started) return
        started = true
        Thread({
            try {
                val server = identity.sslContext().serverSocketFactory.createServerSocket() as SSLServerSocket
                server.reuseAddress = true
                server.enabledProtocols = arrayOf("TLSv1.3")
                server.needClientAuth = true
                server.bind(InetSocketAddress(PORT))
                ui = ui.copy(listening = true, addresses = localAddresses(), error = null)
                while (true) {
                    val socket = server.accept() as SSLSocket
                    Thread({ handle(socket) }, "pcc-conn").start()
                }
            } catch (e: Exception) {
                started = false
                ui = ui.copy(listening = false, error = "Server stopped: ${e.message}")
            }
        }, "pcc-accept").start()
    }

    fun refreshAddresses() {
        ui = ui.copy(addresses = localAddresses())
    }

    /** Turn pairing mode on for two minutes and return the code to show on screen. */
    fun startPairing(): String = synchronized(lock) {
        val c = Pairing.newCode()
        code = c
        codeExpiresAt = System.currentTimeMillis() + PAIRING_WINDOW_MS
        failedAttempts = 0
        ui = ui.copy(pairingCode = c, pairingExpiresAt = codeExpiresAt)
        c
    }

    fun cancelPairing() = synchronized(lock) { endPairing() }

    /** Forget every paired PC and drop the current connection. */
    fun forgetAll() {
        store.clear()
        active?.close()
    }

    private fun endPairing() {
        code = null
        ui = ui.copy(pairingCode = null)
    }

    private fun currentCode(): String? = synchronized(lock) {
        if (code != null && System.currentTimeMillis() > codeExpiresAt) endPairing()
        code
    }

    private fun handle(socket: SSLSocket) {
        var pcName: String? = null
        try {
            socket.soTimeout = HANDSHAKE_MS
            socket.startHandshake()
            val pcCert = socket.session.peerCertificates[0] as X509Certificate
            val pcFp = Pairing.fingerprint(pcCert.encoded)
            val input = DataInputStream(BufferedInputStream(socket.inputStream))
            val out = Frames.Writer(socket.outputStream)

            fun send(json: JSONObject) = out.send(Frames.CONTROL, json.toString().toByteArray(Charsets.UTF_8))
            fun fail(codeName: String): Nothing {
                send(JSONObject().put("type", "error").put("code", codeName))
                throw SecurityException(codeName)
            }

            val hello = readJson(input)
            if (hello.optString("type") != "hello" || hello.optInt("proto") != PROTO) fail("proto")
            pcName = hello.optString("name", "PC").take(64)
            val pcNonce = hello.optString("nonce")
            val known = store.contains(pcFp)
            val pairingCode = currentCode()
            if (!known && pairingCode == null) fail("not_paired")

            val phoneNonce = Pairing.randomNonce()
            send(
                JSONObject().put("type", "hello").put("proto", PROTO).put("name", deviceName)
                    .put("nonce", phoneNonce).put("paired", known),
            )

            if (!known) {
                val msg = readJson(input)
                if (msg.optString("type") != "pair.proof") fail("not_paired")
                val expected = Pairing.proof(pairingCode!!, "pc", identity.fingerprint, pcFp, phoneNonce, pcNonce)
                if (!Pairing.equalConstantTime(expected, msg.optString("mac"))) {
                    synchronized(lock) {
                        failedAttempts++
                        if (failedAttempts >= MAX_ATTEMPTS) endPairing()
                    }
                    fail("bad_code")
                }
                store.add(pcFp, pcName)
                synchronized(lock) { endPairing() } // codes are single use
                send(
                    JSONObject().put("type", "pair.ok")
                        .put("mac", Pairing.proof(pairingCode, "phone", identity.fingerprint, pcFp, phoneNonce, pcNonce)),
                )
            }

            // Authenticated session. One PC at a time: a new one replaces the old.
            synchronized(lock) {
                active?.close()
                active = socket
            }
            ui = ui.copy(connectedPc = pcName)
            socket.soTimeout = DEAD_MS
            while (true) {
                val frame = Frames.read(input)
                if (frame.type != Frames.CONTROL) continue
                val msg = JSONObject(String(frame.payload, Charsets.UTF_8))
                when (msg.optString("type")) {
                    "ping" -> send(JSONObject().put("type", "pong"))
                    "getState" -> send(
                        JSONObject().put("re", msg.optString("id")).put("ok", true).put("state", state()),
                    )
                    else -> send(
                        JSONObject().put("re", msg.optString("id")).put("ok", false)
                            .put("error", JSONObject().put("code", "unsupported").put("msg", "Not supported yet")),
                    )
                }
            }
        } catch (_: Exception) {
            // Closed, timed out or refused. Nothing more to do.
        } finally {
            runCatching { socket.close() }
            synchronized(lock) {
                if (active === socket) {
                    active = null
                    ui = ui.copy(connectedPc = null)
                }
            }
        }
    }

    private fun readJson(input: DataInputStream): JSONObject {
        val frame = Frames.read(input)
        if (frame.type != Frames.CONTROL) throw SecurityException("unexpected frame")
        return JSONObject(String(frame.payload, Charsets.UTF_8))
    }

    private fun state(): JSONObject = JSONObject()
        .put("model", Build.MODEL)
        .put("android", Build.VERSION.RELEASE)
        .put("recording", false)
        .put("storageFreeBytes", Environment.getDataDirectory().usableSpace)

    private fun localAddresses(): List<String> = runCatching {
        NetworkInterface.getNetworkInterfaces().toList()
            .filter { it.isUp && !it.isLoopback }
            .flatMap { it.inetAddresses.toList() }
            .filter { !it.isLoopbackAddress && it.address.size == 4 && it.isSiteLocalAddress }
            .map { it.hostAddress!! }
    }.getOrDefault(emptyList())

    companion object {
        const val PORT = 47800
        const val PROTO = 1
        const val HANDSHAKE_MS = 10_000
        const val DEAD_MS = 7_000
        const val PAIRING_WINDOW_MS = 120_000L
        const val MAX_ATTEMPTS = 3
    }
}
