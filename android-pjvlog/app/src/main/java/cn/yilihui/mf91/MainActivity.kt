package cn.wflhc.pjvlog

import android.annotation.SuppressLint
import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.webkit.DownloadListener
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.appcompat.app.AppCompatActivity
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.Executors

class MainActivity : AppCompatActivity() {
    private lateinit var webView: WebView
    private val configUrl = "https://daohang2.wflhc.cn/api/v1/app-config/pjvlog/android.json?channel=NATURAL"
    private val fallbackUrl = "https://daohang2.wflhc.cn/"

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        webView = WebView(this).apply {
            settings.javaScriptEnabled = true
            settings.domStorageEnabled = true
            settings.mediaPlaybackRequiresUserGesture = false
            settings.userAgentString += " PJVlogApp/1.0.0"
            webViewClient = object : WebViewClient() {
                override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                    val uri = request.url
                    if (uri.scheme == "http" || uri.scheme == "https") return false
                    return openExternally(uri)
                }
            }
            webChromeClient = WebChromeClient()
            setDownloadListener(DownloadListener { url, _, _, _, _ -> openExternally(Uri.parse(url)) })
        }
        setContentView(webView)
        loadRemoteNavigation()
    }

    private fun loadRemoteNavigation() {
        val preferences = getSharedPreferences("bootstrap", MODE_PRIVATE)
        Executors.newSingleThreadExecutor().execute {
            val resolved = try {
                val connection = URL(configUrl).openConnection() as HttpURLConnection
                connection.connectTimeout = 6000
                connection.readTimeout = 6000
                connection.setRequestProperty("Accept", "application/json")
                val body = connection.inputStream.bufferedReader().use { it.readText() }
                val target = JSONObject(body).getJSONObject("data").getString("navigationUrl")
                preferences.edit().putString("navigationUrl", target).apply()
                target
            } catch (_: Exception) {
                preferences.getString("navigationUrl", fallbackUrl) ?: fallbackUrl
            }
            runOnUiThread { webView.loadUrl(resolved) }
        }
    }

    private fun openExternally(uri: Uri): Boolean = try {
        startActivity(Intent(Intent.ACTION_VIEW, uri)); true
    } catch (_: Exception) { false }

    @Deprecated("Deprecated in Java")
    override fun onBackPressed() {
        if (webView.canGoBack()) webView.goBack() else super.onBackPressed()
    }

    override fun onDestroy() { webView.destroy(); super.onDestroy() }
}
