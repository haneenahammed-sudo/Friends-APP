package com.friendsapp.network

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONObject

object ApiClient {
    private const val BASE_URL = "http://10.0.2.2:4000"
    private val client = OkHttpClient()
    private val jsonType = "application/json; charset=utf-8".toMediaType()

    suspend fun post(path: String, payload: JSONObject, token: String? = null): JSONObject =
        withContext(Dispatchers.IO) {
            val builder = Request.Builder()
                .url("$BASE_URL$path")
                .post(payload.toString().toRequestBody(jsonType))
            if (token != null) builder.addHeader("Authorization", "Bearer $token")
            client.newCall(builder.build()).execute().use { res ->
                val body = res.body?.string() ?: "{}"
                JSONObject(body)
            }
        }

    suspend fun get(path: String, token: String): JSONObject =
        withContext(Dispatchers.IO) {
            val request = Request.Builder()
                .url("$BASE_URL$path")
                .addHeader("Authorization", "Bearer $token")
                .get()
                .build()
            client.newCall(request).execute().use { res ->
                val body = res.body?.string() ?: "{}"
                JSONObject(body)
            }
        }
}
