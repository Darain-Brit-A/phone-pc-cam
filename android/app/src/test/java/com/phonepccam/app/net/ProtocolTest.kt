package com.phonepccam.app.net

import java.io.ByteArrayInputStream
import java.io.DataInputStream
import java.io.IOException
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class ProtocolTest {
    private val phoneFp = "aa".repeat(32)
    private val pcFp = "bb".repeat(32)
    private val nPhone = "11".repeat(16)
    private val nPc = "22".repeat(16)

    @Test
    fun proofMatchesDesktopTestVector() {
        // Same vector as desktop/src/main/protocol/protocol.test.ts
        assertEquals(
            "603347f7860a6184cb8836ac00ee91609ba0016c07e912063f0fb09089122afa",
            Pairing.proof("ABCDE-FGHJK", "pc", phoneFp, pcFp, nPhone, nPc),
        )
    }

    @Test
    fun proofDiffersByRoleAndCode() {
        val base = Pairing.proof("ABCDEFGHJK", "pc", phoneFp, pcFp, nPhone, nPc)
        assertNotEquals(base, Pairing.proof("ABCDEFGHJK", "phone", phoneFp, pcFp, nPhone, nPc))
        assertNotEquals(base, Pairing.proof("ABCDEFGHJM", "pc", phoneFp, pcFp, nPhone, nPc))
    }

    @Test
    fun codesUseOnlyReadableCharacters() {
        repeat(50) {
            val code = Pairing.newCode()
            assertEquals(Pairing.CODE_LENGTH, code.length)
            assertTrue(code.all { it in Pairing.ALPHABET })
        }
        assertEquals("ABCDE-FGHJK", Pairing.display("ABCDEFGHJK"))
        assertEquals("ABCDEFGHJK", Pairing.normalize("abcde-fghjk"))
        assertFalse(Pairing.equalConstantTime("ab", "abc"))
    }

    @Test
    fun framesRoundTrip() {
        val bytes = Frames.encode(Frames.CONTROL, "{\"type\":\"ping\"}".toByteArray())
        val frame = Frames.read(DataInputStream(ByteArrayInputStream(bytes)))
        assertEquals(Frames.CONTROL, frame.type)
        assertArrayEquals("{\"type\":\"ping\"}".toByteArray(), frame.payload)
    }

    @Test(expected = IOException::class)
    fun oversizeFramesAreRejected() {
        val header = byteArrayOf(1, 0, 0, 0, 0x7f, 0, 0, 0)
        Frames.read(DataInputStream(ByteArrayInputStream(header)))
    }
}
