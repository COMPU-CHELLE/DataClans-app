package co.compuchelle.mythicshadows

import android.app.KeyguardManager
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.graphics.Bitmap
import android.graphics.PixelFormat
import android.hardware.display.DisplayManager
import android.hardware.display.VirtualDisplay
import android.media.ImageReader
import android.media.projection.MediaProjection
import android.media.projection.MediaProjectionManager
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.PowerManager
import android.os.SystemClock
import java.io.DataOutputStream
import java.io.File
import java.io.FileInputStream
import java.io.FileOutputStream
import java.net.HttpURLConnection
import java.net.URL
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.TimeZone
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicBoolean

/** Foreground MediaProjection service. It captures only after Android consent. */
class ScreenCaptureService : Service() {
  private val notificationChannelId = "screen_capture_v2"
  private var projection: MediaProjection? = null
  private var display: VirtualDisplay? = null
  private var reader: ImageReader? = null
  private var lastCapture = 0L
  private val captureIntervalMs = 60_000L
  private var accessToken = ""
  private var apiBaseUrl = ""
  private val uploader = Executors.newSingleThreadExecutor()
  private val uploading = AtomicBoolean(false)

  companion object {
    @Volatile var running: Boolean = false
  }

  override fun onCreate() {
    super.onCreate()
    running = true
    val manager = getSystemService(NotificationManager::class.java)
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      manager.createNotificationChannel(NotificationChannel(notificationChannelId, "Capturas de MythicShadows", NotificationManager.IMPORTANCE_LOW))
    }
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
      startForeground(1001, notification("Captura autorizada activa"), ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PROJECTION)
    } else {
      startForeground(1001, notification("Captura autorizada activa"))
    }
  }

  private fun notification(message: String): Notification = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
    Notification.Builder(this, notificationChannelId)
      .setContentTitle("MythicShadows • Captura activa")
      .setContentText(message)
      .setCategory(Notification.CATEGORY_SERVICE)
      .setVisibility(Notification.VISIBILITY_PUBLIC)
      .setSmallIcon(android.R.drawable.ic_menu_camera)
      .setOngoing(true)
      .build()
  } else {
    Notification.Builder(this)
      .setContentTitle("MythicShadows")
      .setContentText(message)
      .setSmallIcon(android.R.drawable.ic_menu_camera)
      .setOngoing(true)
      .build()
  }

  private fun updateNotification(message: String) { getSystemService(NotificationManager::class.java).notify(1001, notification(message)) }

  private fun startProjection(code: Int, data: Intent) {
    val manager = getSystemService(Context.MEDIA_PROJECTION_SERVICE) as MediaProjectionManager
    projection = manager.getMediaProjection(code, data)
    projection?.registerCallback(object : MediaProjection.Callback() {
      override fun onStop() { display?.release(); display = null; stopSelf() }
    }, Handler(Looper.getMainLooper()))
    val metrics = resources.displayMetrics
    reader = ImageReader.newInstance(metrics.widthPixels, metrics.heightPixels, PixelFormat.RGBA_8888, 2)
    display = projection?.createVirtualDisplay("MythicShadowsCapture", metrics.widthPixels, metrics.heightPixels, metrics.densityDpi, DisplayManager.VIRTUAL_DISPLAY_FLAG_AUTO_MIRROR, reader?.surface, null, null)
    reader?.setOnImageAvailableListener({ source ->
      val power = getSystemService(Context.POWER_SERVICE) as PowerManager
      val keyguard = getSystemService(Context.KEYGUARD_SERVICE) as KeyguardManager
      if (!power.isInteractive || keyguard.isKeyguardLocked) { source.acquireLatestImage()?.close(); return@setOnImageAvailableListener }
      if (SystemClock.elapsedRealtime() - lastCapture < captureIntervalMs) { source.acquireLatestImage()?.close(); return@setOnImageAvailableListener }
      val image = source.acquireLatestImage() ?: return@setOnImageAvailableListener
      lastCapture = SystemClock.elapsedRealtime()
      saveAndUpload(image)
    }, Handler(Looper.getMainLooper()))
  }

  private fun saveAndUpload(image: android.media.Image) {
    val file = saveImage(image) ?: run { updateNotification("No se pudo preparar la captura"); return }
    if (accessToken.isBlank() || apiBaseUrl.isBlank()) { updateNotification("Captura pendiente: falta la sesión"); return }
    if (uploading.getAndSet(true)) return
    uploader.execute {
      try {
        if (upload(file, timestamp())) {
          file.delete()
          updateNotification("Última captura subida: ${SimpleDateFormat("HH:mm", Locale.US).format(Date())}")
        } else {
          lastCapture = SystemClock.elapsedRealtime() - captureIntervalMs + 30_000L
          updateNotification("No se pudo subir la captura; se reintentará")
        }
      } finally { uploading.set(false) }
    }
  }

  private fun saveImage(image: android.media.Image): File? {
    var saved: File? = null
    image.use {
      val plane = it.planes[0]
      val width = it.width
      val height = it.height
      val paddedWidth = plane.rowStride / plane.pixelStride
      val bitmap = Bitmap.createBitmap(paddedWidth, height, Bitmap.Config.ARGB_8888)
      bitmap.copyPixelsFromBuffer(plane.buffer)
      val cropped = if (paddedWidth != width) Bitmap.createBitmap(bitmap, 0, 0, width, height) else bitmap
      val dir = File(filesDir, "captures").apply { mkdirs() }
      saved = File(dir, "screen-${System.currentTimeMillis()}.jpg")
      FileOutputStream(saved!!).use { output -> cropped.compress(Bitmap.CompressFormat.JPEG, 85, output) }
      if (cropped !== bitmap) bitmap.recycle()
      cropped.recycle()
    }
    return saved
  }

  private fun timestamp(): String = SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ssXXX", Locale.US).apply { timeZone = TimeZone.getTimeZone("UTC") }.format(Date())

  private fun upload(file: File, capturedAt: String): Boolean {
    val boundary = "----MythicShadows${System.currentTimeMillis()}"
    val connection = (URL("${apiBaseUrl.trimEnd('/')}/mobile/captures").openConnection() as HttpURLConnection).apply {
      requestMethod = "POST"
      doOutput = true
      connectTimeout = 15_000
      readTimeout = 30_000
      setRequestProperty("Accept", "application/json")
      setRequestProperty("Authorization", "Bearer $accessToken")
      setRequestProperty("Content-Type", "multipart/form-data; boundary=$boundary")
    }
    return try {
      DataOutputStream(connection.outputStream).use { output ->
        output.writeBytes("--$boundary\r\n")
        output.writeBytes("Content-Disposition: form-data; name=\"image\"; filename=\"${file.name}\"\r\n")
        output.writeBytes("Content-Type: image/jpeg\r\n\r\n")
        FileInputStream(file).use { input -> input.copyTo(output) }
        output.writeBytes("\r\n--$boundary\r\n")
        output.writeBytes("Content-Disposition: form-data; name=\"captured_at\"\r\n\r\n$capturedAt\r\n")
        output.writeBytes("--$boundary--\r\n")
      }
      connection.responseCode in 200..299
    } catch (_: Exception) { false } finally { connection.disconnect() }
  }

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    val code = intent?.getIntExtra("resultCode", 0) ?: 0
    val data = intent?.getParcelableExtra<Intent>("resultData")
    accessToken = intent?.getStringExtra("accessToken") ?: accessToken
    apiBaseUrl = intent?.getStringExtra("apiBaseUrl") ?: apiBaseUrl
    if (code != 0 && data != null && projection == null) startProjection(code, data)
    return START_STICKY
  }

  override fun onDestroy() {
    running = false
    display?.release(); reader?.close(); projection?.stop(); uploader.shutdownNow(); super.onDestroy()
  }

  override fun onBind(intent: Intent?): IBinder? = null
}
