package com.phonepccam.app

import android.app.Application
import com.phonepccam.app.net.PhoneServer

class PccApp : Application() {
    val server: PhoneServer by lazy { PhoneServer(this) }
}
