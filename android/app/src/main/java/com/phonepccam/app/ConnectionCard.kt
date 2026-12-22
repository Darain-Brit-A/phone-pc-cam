package com.phonepccam.app

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.phonepccam.app.net.Pairing
import com.phonepccam.app.net.PhoneServer
import kotlinx.coroutines.delay

@Composable
fun ConnectionCard(server: PhoneServer, modifier: Modifier = Modifier) {
    val ui = server.ui
    var now by remember { mutableLongStateOf(System.currentTimeMillis()) }
    LaunchedEffect(ui.pairingCode) {
        while (true) {
            now = System.currentTimeMillis()
            server.refreshAddresses()
            delay(1000)
        }
    }
    val secondsLeft = ((ui.pairingExpiresAt - now) / 1000).coerceAtLeast(0)
    val pairing = ui.pairingCode != null && secondsLeft > 0

    Card(
        modifier = modifier.fillMaxWidth(),
        colors = CardDefaults.cardColors(containerColor = Color(0xE6171A21)),
    ) {
        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            when {
                ui.connectedPc != null -> {
                    Text("Connected to ${ui.connectedPc}", style = MaterialTheme.typography.titleMedium)
                    Text("Controlled from your PC.", style = MaterialTheme.typography.bodyMedium)
                }
                pairing -> {
                    Text("Enter this code in the PC app", style = MaterialTheme.typography.titleMedium)
                    Text(
                        Pairing.display(ui.pairingCode!!),
                        fontSize = 30.sp,
                        fontWeight = FontWeight.Bold,
                        fontFamily = FontFamily.Monospace,
                    )
                    Text("Valid for $secondsLeft s", style = MaterialTheme.typography.bodyMedium)
                    OutlinedButton(onClick = { server.cancelPairing() }) { Text("Cancel") }
                }
                else -> {
                    Text(
                        if (ui.listening) "Ready for your PC" else "Starting…",
                        style = MaterialTheme.typography.titleMedium,
                    )
                    if (ui.addresses.isNotEmpty()) {
                        Text("Wi-Fi address: ${ui.addresses.joinToString(", ")}", style = MaterialTheme.typography.bodyMedium)
                    }
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        Button(onClick = { server.startPairing() }, enabled = ui.listening) { Text("Pair with PC") }
                    }
                }
            }
            ui.error?.let { Text(it, color = MaterialTheme.colorScheme.error) }
        }
    }
}
