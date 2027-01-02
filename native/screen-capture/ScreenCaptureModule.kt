package co.compuchelle.mythicshadows

import android.app.Activity
import android.content.Intent
import android.media.projection.MediaProjectionManager
import com.facebook.react.bridge.BaseActivityEventListener
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod

class ScreenCaptureModule(private val context: ReactApplicationContext) : ReactContextBaseJavaModule(context) {
  private var permissionPromise: Promise? = null
  private var accessToken = ""
  private var apiBaseUrl = ""

  private val listener = object : BaseActivityEventListener() {
    override fun onActivityResult(activity: Activity, requestCode: Int, resultCode: Int, data: Intent?) {
      if (requestCode != REQUEST_CODE) return
      val current = permissionPromise
      permissionPromise = null
      if (resultCode == Activity.RESULT_OK && data != null) {
        val intent = Intent(context, ScreenCaptureService::class.java).apply {
          putExtra("resultCode", resultCode)
          putExtra("resultData", data)
          putExtra("accessToken", accessToken)
          putExtra("apiBaseUrl", apiBaseUrl)
        }
        context.startForegroundService(intent)
        current?.resolve(true)
      } else {
        current?.resolve(false)
      }
    }
  }

  init { context.addActivityEventListener(listener) }

  override fun getName() = "MythicScreenCapture"

  @ReactMethod
  fun requestPermission(token: String, baseUrl: String, result: Promise) {
    val activity = context.currentActivity ?: run {
      result.reject("NO_ACTIVITY", "No hay una actividad activa")
      return
    }
    if (ScreenCaptureService.running) {
      result.resolve(true)
      return
    }
    permissionPromise?.reject("CANCELLED", "Se reemplazó una solicitud anterior")
    permissionPromise = result
    accessToken = token
    apiBaseUrl = baseUrl
    val manager = activity.getSystemService(MediaProjectionManager::class.java)
    activity.startActivityForResult(manager.createScreenCaptureIntent(), REQUEST_CODE)
  }

  @ReactMethod
  fun stop() { context.stopService(Intent(context, ScreenCaptureService::class.java)) }

  @ReactMethod
  fun isRunning(result: Promise) { result.resolve(ScreenCaptureService.running) }

  private companion object { const val REQUEST_CODE = 9001 }
}
