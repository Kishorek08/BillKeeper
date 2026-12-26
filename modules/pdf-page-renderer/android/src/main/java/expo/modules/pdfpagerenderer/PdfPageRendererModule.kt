package expo.modules.pdfpagerenderer

import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.pdf.PdfRenderer
import android.net.Uri
import android.os.ParcelFileDescriptor
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File
import java.io.FileOutputStream

class PdfPageRendererModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("PdfPageRenderer")

    AsyncFunction("renderPagesAsync") { pdfUri: String, maxPages: Int, targetWidth: Int ->
      val reactContext = appContext.reactContext
        ?: throw IllegalStateException("React context unavailable")

      val pfd: ParcelFileDescriptor = if (pdfUri.startsWith("content://")) {
        reactContext.contentResolver.openFileDescriptor(Uri.parse(pdfUri), "r")
          ?: throw IllegalArgumentException("Could not open PDF content URI")
      } else {
        val rawPath = if (pdfUri.startsWith("file://")) {
          Uri.parse(pdfUri).path ?: pdfUri.removePrefix("file://")
        } else {
          pdfUri
        }
        val file = File(rawPath)
        if (!file.exists()) {
          throw IllegalArgumentException("PDF file does not exist")
        }
        ParcelFileDescriptor.open(file, ParcelFileDescriptor.MODE_READ_ONLY)
      }

      val outPaths = mutableListOf<String>()
      pfd.use { descriptor ->
        PdfRenderer(descriptor).use { renderer ->
          val total = renderer.pageCount
          val count = minOf(total, maxOf(1, maxPages))
          val widthCap = targetWidth.coerceIn(900, 2400)
          val stamp = System.currentTimeMillis()

          for (i in 0 until count) {
            renderer.openPage(i).use { page ->
              val safePageWidth = maxOf(1, page.width)
              val safePageHeight = maxOf(1, page.height)
              val renderWidth = widthCap
              val renderHeight = maxOf(1, (renderWidth.toFloat() * safePageHeight / safePageWidth).toInt())

              val bitmap = Bitmap.createBitmap(renderWidth, renderHeight, Bitmap.Config.ARGB_8888)
              try {
                val canvas = Canvas(bitmap)
                canvas.drawColor(Color.WHITE)
                page.render(bitmap, null, null, PdfRenderer.Page.RENDER_MODE_FOR_DISPLAY)

                val outFile = File(reactContext.cacheDir, "bk_rendered_${stamp}_p${i}.jpg")
                FileOutputStream(outFile).use { fos ->
                  bitmap.compress(Bitmap.CompressFormat.JPEG, 92, fos)
                }
                outPaths.add(Uri.fromFile(outFile).toString())
              } finally {
                bitmap.recycle()
              }
            }
          }
        }
      }
      return@AsyncFunction outPaths
    }
  }
}
