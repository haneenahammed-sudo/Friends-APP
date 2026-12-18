package com.friendsapp

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import com.friendsapp.network.ApiClient
import kotlinx.coroutines.launch
import org.json.JSONObject

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContent {
            MaterialTheme(colorScheme = darkColorScheme()) {
                Surface(modifier = Modifier.fillMaxSize()) {
                    FriendsAppRoot()
                }
            }
        }
    }
}

@Composable
fun FriendsAppRoot() {
    val scope = rememberCoroutineScope()
    var token by remember { mutableStateOf<String?>(null) }
    var isPremium by remember { mutableStateOf(false) }
    var phone by remember { mutableStateOf("+15550000001") }
    var otp by remember { mutableStateOf("123456") }
    var statusText by remember { mutableStateOf("") }
    var selectedTab by remember { mutableIntStateOf(0) }

    if (token == null) {
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(24.dp),
            verticalArrangement = Arrangement.Center
        ) {
            Text("Friends App", style = MaterialTheme.typography.headlineMedium)
            Spacer(Modifier.height(16.dp))
            OutlinedTextField(
                value = phone,
                onValueChange = { phone = it },
                label = { Text("Mobile Number") },
                modifier = Modifier.fillMaxWidth()
            )
            Spacer(Modifier.height(8.dp))
            OutlinedTextField(
                value = otp,
                onValueChange = { otp = it },
                label = { Text("OTP Code") },
                modifier = Modifier.fillMaxWidth()
            )
            Spacer(Modifier.height(16.dp))
            Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                Button(onClick = {
                    scope.launch {
                        val res = ApiClient.post("/auth/request-otp", JSONObject().put("phoneNumber", phone))
                        statusText = res.optString("message", "OTP Requested")
                    }
                }) { Text("Send OTP") }

                Button(onClick = {
                    scope.launch {
                        val res = ApiClient.post(
                            "/auth/verify-otp",
                            JSONObject().put("phoneNumber", phone).put("otpCode", otp)
                        )
                        val t = res.optString("token")
                        if (t.isNotEmpty()) {
                            token = t
                            isPremium = res.optJSONObject("user")?.optBoolean("isPremium") ?: false
                        } else {
                            statusText = res.optString("error", "Login failed")
                        }
                    }
                }) { Text("Verify & Login") }
            }
            if (statusText.isNotEmpty()) {
                Spacer(Modifier.height(12.dp))
                Text(statusText, color = MaterialTheme.colorScheme.primary)
            }
        }
        return
    }

    Scaffold(
        bottomBar = {
            NavigationBar {
                NavigationBarItem(selected = selectedTab == 0, onClick = { selectedTab = 0 }, label = { Text("Friends") }, icon = {})
                NavigationBarItem(selected = selectedTab == 1, onClick = { selectedTab = 1 }, label = { Text("Events") }, icon = {})
                NavigationBarItem(selected = selectedTab == 2, onClick = { selectedTab = 2 }, label = { Text("Celebs") }, icon = {})
                NavigationBarItem(selected = selectedTab == 3, onClick = { selectedTab = 3 }, label = { Text("Support") }, icon = {})
            }
        }
    ) { padding ->
        Column(modifier = Modifier.padding(padding).padding(16.dp)) {
            if (statusText.isNotEmpty()) {
                Text(statusText, color = MaterialTheme.colorScheme.secondary)
                Spacer(Modifier.height(8.dp))
            }
            when (selectedTab) {
                0 -> {
                    Text("Randomly Connect Friends", style = MaterialTheme.typography.titleLarge)
                    Spacer(Modifier.height(12.dp))
                    Button(onClick = {
                        scope.launch {
                            val res = ApiClient.post("/matchmaking/join", JSONObject(), token)
                            statusText = "Match status: ${res.optString("status")}"
                        }
                    }) { Text("Start Random Audio Call") }
                }
                1 -> {
                    Text("Location-Based Events", style = MaterialTheme.typography.titleLarge)
                    Spacer(Modifier.height(12.dp))
                    Button(onClick = {
                        scope.launch {
                            val res = ApiClient.get("/events?lat=37.7749&lng=-122.4194&radiusKm=50", token!!)
                            val count = res.optJSONArray("events")?.length() ?: 0
                            statusText = "Found $count nearby events"
                        }
                    }) { Text("Load Nearby Events") }
                }
                2 -> {
                    Text("Celebrities (Premium Audio/Video)", style = MaterialTheme.typography.titleLarge)
                    Spacer(Modifier.height(8.dp))
                    Text(if (isPremium) "Premium Active" else "Free Plan — Upgrade to call celebrities")
                    Spacer(Modifier.height(12.dp))
                    if (!isPremium) {
                        Button(onClick = {
                            scope.launch {
                                ApiClient.post("/auth/upgrade-premium", JSONObject(), token)
                                isPremium = true
                                statusText = "Upgraded to Premium!"
                            }
                        }) { Text("Upgrade to Premium") }
                    }
                }
                3 -> {
                    Text("Customer Care (Call & Text)", style = MaterialTheme.typography.titleLarge)
                    Spacer(Modifier.height(12.dp))
                    Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                        Button(onClick = {
                            scope.launch {
                                val res = ApiClient.post(
                                    "/support/tickets",
                                    JSONObject().put("channel", "CALL").put("subject", "Android Support Call"),
                                    token
                                )
                                statusText = "Support call room: ${res.optJSONObject("ticket")?.optString("roomName")}"
                            }
                        }) { Text("Call Support") }
                        Button(onClick = {
                            scope.launch {
                                ApiClient.post(
                                    "/support/tickets",
                                    JSONObject().put("channel", "TEXT").put("subject", "Android Support Chat"),
                                    token
                                )
                                statusText = "Support text ticket opened"
                            }
                        }) { Text("Text Support") }
                    }
                }
            }
        }
    }
}
