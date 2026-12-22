package com.phonepccam.app.net

import java.io.DataInputStream
import java.io.IOException
import java.io.OutputStream
import java.nio.ByteBuffer

/** Frame header: u8 type | u8 flags | u16 reserved | u32 length (big-endian), then the payload. */
object Frames {
    const val CONTROL = 1
    const val VIDEO = 2
    const val FILE_DATA = 3
    const val FILE_ACK = 4
    const val MAX_PAYLOAD = 1 shl 20

    class Frame(val type: Int, val payload: ByteArray)

    fun encode(type: Int, payload: ByteArray): ByteArray {
        require(payload.size <= MAX_PAYLOAD) { "frame too large" }
        val buf = ByteBuffer.allocate(8 + payload.size)
        buf.put(type.toByte()).put(0).putShort(0).putInt(payload.size).put(payload)
        return buf.array()
    }

    /** Blocks until a whole frame arrives. Throws on end of stream or an oversize frame. */
    fun read(input: DataInputStream): Frame {
        val header = ByteArray(8)
        input.readFully(header)
        val buf = ByteBuffer.wrap(header)
        val type = buf.get().toInt() and 0xff
        buf.get(); buf.getShort()
        val length = buf.getInt()
        if (length < 0 || length > MAX_PAYLOAD) throw IOException("frame too large")
        val payload = ByteArray(length)
        input.readFully(payload)
        return Frame(type, payload)
    }

    /** Thread-safe writer: pings, replies and events may be sent from different threads. */
    class Writer(private val out: OutputStream) {
        fun send(type: Int, payload: ByteArray) {
            val bytes = encode(type, payload)
            synchronized(this) {
                out.write(bytes)
                out.flush()
            }
        }
    }
}
