package com.sagreramarc.calcounter

import android.Manifest
import android.annotation.SuppressLint
import android.appwidget.AppWidgetManager
import android.content.ActivityNotFoundException
import android.content.ComponentName
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Bundle
import android.webkit.JavascriptInterface
import android.webkit.PermissionRequest
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import android.widget.Toast
import androidx.activity.ComponentActivity
import androidx.activity.addCallback
import androidx.activity.result.contract.ActivityResultContracts
import androidx.core.view.ViewCompat
import androidx.credentials.CredentialManager
import androidx.credentials.GetCredentialRequest
import androidx.credentials.exceptions.GetCredentialCancellationException
import androidx.credentials.exceptions.NoCredentialException
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.health.connect.client.HealthConnectClient
import androidx.health.connect.client.PermissionController
import androidx.lifecycle.lifecycleScope
import com.google.android.libraries.identity.googleid.GetSignInWithGoogleOption
import com.google.android.libraries.identity.googleid.GoogleIdTokenCredential
import kotlinx.coroutines.launch
import org.json.JSONObject

/** La web de Cal Counter a pantalla completa, con un puente para widgets y Health Connect. */
class MainActivity : ComponentActivity() {
    private lateinit var web: WebView
    private val health by lazy { Health(this) }
    private var fileCallback: ValueCallback<Array<Uri>>? = null
    private var camera: PermissionRequest? = null
    private var export: String? = null

    private val askHealth = registerForActivityResult(PermissionController.createRequestPermissionResultContract()) { sendHealth() }
    private val pickFile = registerForActivityResult(ActivityResultContracts.StartActivityForResult()) {
        fileCallback?.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(it.resultCode, it.data))
        fileCallback = null
    }
    private val askCamera = registerForActivityResult(ActivityResultContracts.RequestPermission()) { ok ->
        camera?.let { if (ok) it.grant(arrayOf(PermissionRequest.RESOURCE_VIDEO_CAPTURE)) else it.deny() }
        camera = null
    }
    private val saveExport = registerForActivityResult(ActivityResultContracts.CreateDocument("application/json")) { uri ->
        val text = export
        export = null
        if (uri == null || text == null) return@registerForActivityResult
        val ok = runCatching { contentResolver.openOutputStream(uri)!!.use { it.write(text.toByteArray()) } }.isSuccess
        toast(if (ok) "Copia guardada" else "No se pudo guardar la copia")
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(b: Bundle?) {
        super.onCreate(b)
        WindowCompat.setDecorFitsSystemWindows(window, false)
        WindowCompat.getInsetsController(window, window.decorView).apply {
            isAppearanceLightStatusBars = true
            isAppearanceLightNavigationBars = true
        }
        web = WebView(this).apply {
            setBackgroundColor(getColor(R.color.bg))
            settings.javaScriptEnabled = true
            settings.domStorageEnabled = true
            settings.mediaPlaybackRequiresUserGesture = false
            addJavascriptInterface(Bridge(), "CalNative")
            webViewClient = Client()
            webChromeClient = Chrome()
        }
        val root = FrameLayout(this).apply { setBackgroundColor(getColor(R.color.bg)); addView(web) }
        ViewCompat.setOnApplyWindowInsetsListener(root) { v, insets ->
            val i = insets.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout() or WindowInsetsCompat.Type.ime())
            v.setPadding(i.left, i.top, i.right, i.bottom)
            WindowInsetsCompat.CONSUMED
        }
        setContentView(root)
        onBackPressedDispatcher.addCallback(this) {
            web.evaluateJavascript("!!(window.calBack && window.calBack())") { if (it != "true") moveTaskToBack(true) }
        }
        RefreshWorker.schedule(this)
        web.loadUrl(HOME + if (intent.getStringExtra("tab") == "cardio") "#cardio" else "")
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        val tab = intent.getStringExtra("tab") ?: return
        if (tab in setOf("diary", "cardio")) js("window.calGo && window.calGo('$tab')")
    }

    override fun onResume() {
        super.onResume()
        sendHealth()
    }

    override fun onStop() {
        super.onStop()
        RingWidget.updateAll(this)
    }

    private fun js(code: String) = web.evaluateJavascript(code, null)
    private fun toast(t: String) = Toast.makeText(this, t, Toast.LENGTH_LONG).show()

    private fun sendHealth() {
        lifecycleScope.launch {
            val r = try {
                health.read(30)
            } catch (e: Exception) {
                android.util.Log.w("CalCounter", "No se pudo leer Health Connect", e)
                JSONObject().put("state", "error")
            }
            js("window.calHealth && window.calHealth($r)")
            RingWidget.updateAll(this@MainActivity)
        }
    }

    // Google no permite iniciar sesión dentro de un WebView: se usa el selector de cuentas del sistema.
    private fun googleSignIn(clientId: String) {
        lifecycleScope.launch {
            val r = JSONObject()
            try {
                val request = GetCredentialRequest.Builder().addCredentialOption(GetSignInWithGoogleOption.Builder(clientId).build()).build()
                val c = CredentialManager.create(this@MainActivity).getCredential(this@MainActivity, request).credential
                r.put("credential", GoogleIdTokenCredential.createFrom(c.data).idToken)
            } catch (e: GetCredentialCancellationException) {
                r.put("error", "cancelled")
            } catch (e: NoCredentialException) {
                r.put("error", "no_account")
            } catch (e: Exception) {
                android.util.Log.w("CalCounter", "No se pudo entrar con Google", e)
                r.put("error", "failed")
            }
            js("window.calGoogle && window.calGoogle($r)")
        }
    }

    private fun open(uri: Uri) = try {
        startActivity(Intent(Intent.ACTION_VIEW, uri))
    } catch (e: ActivityNotFoundException) {
        toast("No hay ninguna app para abrir este enlace")
    }

    /** window.CalNative en js/native.js. Solo la web de HOME puede cargarse en el WebView. */
    inner class Bridge {
        @JavascriptInterface fun setWidgets(json: String) {
            Store.saveWeb(applicationContext, json)
            runOnUiThread { RingWidget.updateAll(applicationContext) }
        }

        @JavascriptInterface fun refreshHealth() = runOnUiThread { sendHealth() }

        @JavascriptInterface fun connectHealth() = runOnUiThread {
            when (health.sdk) {
                HealthConnectClient.SDK_AVAILABLE -> askHealth.launch(health.wanted())
                HealthConnectClient.SDK_UNAVAILABLE_PROVIDER_UPDATE_REQUIRED ->
                    open(Uri.parse("https://play.google.com/store/apps/details?id=com.google.android.apps.healthdata"))
                else -> sendHealth()
            }
        }

        @JavascriptInterface fun pinWidget(kind: String) = runOnUiThread {
            val m = AppWidgetManager.getInstance(this@MainActivity)
            val w = if (kind == "cardio") CardioWidget::class.java else KcalWidget::class.java
            if (!m.isRequestPinAppWidgetSupported || !m.requestPinAppWidget(ComponentName(this@MainActivity, w), null, null)) {
                toast("Mantén pulsada la pantalla de inicio, toca Widgets y busca Cal Counter")
            }
        }

        @JavascriptInterface fun googleSignIn(clientId: String) = runOnUiThread { this@MainActivity.googleSignIn(clientId) }

        @JavascriptInterface fun saveFile(name: String, text: String) = runOnUiThread {
            export = text
            saveExport.launch(name)
        }
    }

    inner class Client : WebViewClient() {
        override fun shouldOverrideUrlLoading(v: WebView, r: WebResourceRequest): Boolean {
            // Descargas de la app, Google AI Studio…: fuera, en el navegador.
            if (r.url.scheme == "https" && r.url.host == Uri.parse(HOME).host) return false
            open(r.url)
            return true
        }

        override fun onReceivedError(v: WebView, r: WebResourceRequest, e: WebResourceError) {
            if (!r.isForMainFrame) return
            v.loadDataWithBaseURL(HOME, OFFLINE, "text/html", "utf-8", null)
        }
    }

    inner class Chrome : WebChromeClient() {
        override fun onPermissionRequest(r: PermissionRequest) {
            if (r.origin.host != Uri.parse(HOME).host || PermissionRequest.RESOURCE_VIDEO_CAPTURE !in r.resources) return r.deny()
            if (checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) {
                r.grant(arrayOf(PermissionRequest.RESOURCE_VIDEO_CAPTURE))
            } else {
                camera = r
                askCamera.launch(Manifest.permission.CAMERA)
            }
        }

        override fun onShowFileChooser(v: WebView, cb: ValueCallback<Array<Uri>>, p: FileChooserParams): Boolean {
            fileCallback?.onReceiveValue(null)
            fileCallback = cb
            return try {
                pickFile.launch(p.createIntent())
                true
            } catch (e: ActivityNotFoundException) {
                fileCallback = null
                false
            }
        }
    }

    companion object {
        const val HOME = "https://cal-counter-app.vercel.app/"
        private const val OFFLINE = """<meta name=viewport content="width=device-width"><body style="margin:0;height:100vh;display:grid;place-content:center;justify-items:center;gap:20px;background:#fff;color:#111214;font:17px sans-serif;text-align:center;padding:0 32px">
            <div>La primera vez hace falta conexión a internet.</div><a href="$HOME" style="background:#111214;color:#fff;padding:14px 28px;border-radius:24px;font-weight:bold;text-decoration:none">Reintentar</a>"""
    }
}
