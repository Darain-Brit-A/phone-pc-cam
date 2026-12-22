package com.phonepccam.app.net

import java.security.MessageDigest
import java.security.SecureRandom
import javax.crypto.Mac
import javax.crypto.spec.SecretKeySpec

object Pairing {
    /** No 0/O, 1/I/L or U, so codes are easy to read and type. */
    const val ALPHABET = "ABCDEFGHJKMNPQRSTVWXYZ23456789"
    const val CODE_LENGTH = 10

    fun newCode(random: SecureRandom = SecureRandom()): String =
        buildString { repeat(CODE_LENGTH) { append(ALPHABET[random.nextInt(ALPHABET.length)]) } }

    fun display(code: String): String = code.chunked(5).joinToString("-")

    fun normalize(input: String): String = input.uppercase().filter { it in ALPHABET }

    /**
     * Proof that the other side knows the pairing code, bound to both certificate fingerprints and
     * both nonces so that a man in the middle cannot relay it. Must match desktop/src/main/protocol/pairing.ts.
     */
    fun proof(code: String, role: String, phoneFp: String, pcFp: String, phoneNonce: String, pcNonce: String): String {
        val message = listOf("pcc-pair", role, phoneFp, pcFp, phoneNonce, pcNonce).joinToString("|")
        val mac = Mac.getInstance("HmacSHA256")
        mac.init(SecretKeySpec(normalize(code).toByteArray(Charsets.UTF_8), "HmacSHA256"))
        return hex(mac.doFinal(message.toByteArray(Charsets.UTF_8)))
    }

    fun equalConstantTime(a: String, b: String): Boolean =
        MessageDigest.isEqual(a.toByteArray(Charsets.UTF_8), b.toByteArray(Charsets.UTF_8))

    fun hex(bytes: ByteArray): String = bytes.joinToString("") { "%02x".format(it) }

    fun randomNonce(random: SecureRandom = SecureRandom()): String =
        hex(ByteArray(16).also { random.nextBytes(it) })

    fun fingerprint(der: ByteArray): String = hex(MessageDigest.getInstance("SHA-256").digest(der))
}
