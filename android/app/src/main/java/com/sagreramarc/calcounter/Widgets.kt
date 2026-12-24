package com.sagreramarc.calcounter

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.res.Configuration
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.os.Bundle
import android.widget.RemoteViews
import androidx.core.content.res.ResourcesCompat
import java.text.NumberFormat
import java.util.Locale
import kotlin.math.abs
import kotlin.math.min

/** Dibuja los widgets con el estilo de la app: blanco, número grande y anillo. */
object WidgetArt {
    private val INK = Color.parseColor("#111214")
    private val MUTED = Color.parseColor("#696D76")
    private val TRACK = Color.parseColor("#E3E5E8")
    private val GREEN = Color.parseColor("#0F8552")
    private val RED = Color.parseColor("#D6363C")

    fun fmt(n: Number): String = NumberFormat.getIntegerInstance(Locale("es", "ES")).format(n)

    /** [big] y [small] van dentro del anillo (o a su lado si el widget es ancho y bajo); [extra], aparte. */
    private fun draw(c: Context, wDp: Int, hDp: Int, level: Float, color: Int, big: String, small: String, extra: String?): Bitmap {
        val d = min(c.resources.displayMetrics.density, 3f)
        val w = (wDp * d).toInt().coerceIn(60, 1400)
        val h = (hDp * d).toInt().coerceIn(60, 1400)
        val bmp = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888)
        val cv = Canvas(bmp)
        cv.drawRoundRect(0f, 0f, w.toFloat(), h.toFloat(), 26 * d, 26 * d, Paint(Paint.ANTI_ALIAS_FLAG).apply { this.color = Color.WHITE })
        val pad = 14 * d
        val ink = if (color == RED) RED else INK

        if (w > h * 1.5f) {
            val size = h - pad * 2
            ring(cv, w - pad - size / 2, h / 2f, size, level, color)
            val max = w - size - pad * 3.4f
            val lines = listOfNotNull(Triple(big, 800, min(36 * d, h * 0.42f)), Triple(small, 600, min(14 * d, h * 0.17f)), extra?.let { Triple(it, 600, min(14 * d, h * 0.17f)) })
            var y = (h - lines.sumOf { (it.third * 1.12f).toDouble() }.toFloat()) / 2
            lines.forEachIndexed { i, (t, weight, size) ->
                y += size * 1.12f
                line(c, cv, t, pad * 1.4f, y - size * 0.2f, size, weight, if (i == 0) ink else MUTED, max, Paint.Align.LEFT)
            }
            return bmp
        }
        val foot = if (extra != null) 22 * d else 0f
        val size = min(w - pad * 2, h - pad * 2 - foot)
        val cy = (h - foot) / 2
        ring(cv, w / 2f, cy, size, level, color)
        val inner = size * 0.70f
        line(c, cv, big, w / 2f, cy + size * 0.06f, size * 0.29f, 800, ink, inner, Paint.Align.CENTER)
        line(c, cv, small, w / 2f, cy + size * 0.20f, size * 0.105f, 600, MUTED, inner * 0.92f, Paint.Align.CENTER)
        if (extra != null) line(c, cv, extra, w / 2f, h - pad, 14 * d, 700, INK, w - pad * 2, Paint.Align.CENTER)
        return bmp
    }

    private fun ring(cv: Canvas, cx: Float, cy: Float, size: Float, level: Float, color: Int) {
        val p = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.STROKE; strokeWidth = size * 0.09f; strokeCap = Paint.Cap.ROUND; this.color = TRACK }
        val r = (size - p.strokeWidth) / 2
        cv.drawCircle(cx, cy, r, p)
        if (level <= 0f) return
        p.color = color
        cv.drawArc(cx - r, cy - r, cx + r, cy + r, -90f, 360f * level.coerceAtMost(1f), false, p)
    }

    private fun line(c: Context, cv: Canvas, t: String, x: Float, y: Float, size: Float, weight: Int, color: Int, max: Float, align: Paint.Align) {
        val p = Paint(Paint.ANTI_ALIAS_FLAG or Paint.SUBPIXEL_TEXT_FLAG).apply {
            this.color = color
            typeface = ResourcesCompat.getFont(c, R.font.onest)
            fontVariationSettings = "'wght' $weight"
            textSize = size
            textAlign = align
            if (weight == 800) letterSpacing = -0.05f
        }
        val tw = p.measureText(t)
        if (tw > max) p.textSize *= max / tw
        cv.drawText(t, x, y, p)
    }

    fun kcal(c: Context, w: Int, h: Int, k: Store.Kcal): Bitmap {
        val over = k.left < 0
        val eaten = 1f - k.left.toFloat() / k.budget.coerceAtLeast(1)
        return draw(c, w, h, eaten, if (over) RED else INK, fmt(abs(k.left)), if (over) "kcal de más" else "kcal restantes", null)
    }

    fun cardio(c: Context, w: Int, h: Int, s: Store.Cardio): Bitmap =
        draw(c, w, h, s.min.toFloat() / s.goal, GREEN, fmt(s.min), "de ${fmt(s.goal)} min cardio", if (s.steps == null) "Conecta tus pasos" else "${fmt(s.steps)} pasos")
}

abstract class RingWidget : AppWidgetProvider() {
    abstract val tab: String
    abstract fun art(c: Context, w: Int, h: Int): Bitmap
    abstract fun describe(c: Context): String

    override fun onEnabled(c: Context) = RefreshWorker.schedule(c)

    override fun onUpdate(c: Context, m: AppWidgetManager, ids: IntArray) {
        ids.forEach { paint(c, m, it) }
        RefreshWorker.schedule(c)
    }

    override fun onAppWidgetOptionsChanged(c: Context, m: AppWidgetManager, id: Int, o: Bundle) = paint(c, m, id)

    private fun paint(c: Context, m: AppWidgetManager, id: Int) {
        val o = m.getAppWidgetOptions(id)
        val land = c.resources.configuration.orientation == Configuration.ORIENTATION_LANDSCAPE
        val w = o.getInt(if (land) AppWidgetManager.OPTION_APPWIDGET_MAX_WIDTH else AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH).takeIf { it > 0 } ?: 150
        val h = o.getInt(if (land) AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT else AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT).takeIf { it > 0 } ?: 150
        val open = Intent(c, MainActivity::class.java).putExtra("tab", tab).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        val v = RemoteViews(c.packageName, R.layout.widget)
        v.setImageViewBitmap(R.id.art, art(c, w, h))
        v.setContentDescription(R.id.art, describe(c))
        v.setOnClickPendingIntent(android.R.id.background, PendingIntent.getActivity(c, tab.hashCode(), open, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE))
        m.updateAppWidget(id, v)
    }

    companion object {
        fun updateAll(c: Context) {
            val m = AppWidgetManager.getInstance(c)
            listOf(KcalWidget(), CardioWidget()).forEach { w ->
                m.getAppWidgetIds(ComponentName(c, w.javaClass)).forEach { w.paint(c, m, it) }
            }
        }
    }
}

class KcalWidget : RingWidget() {
    override val tab = "diary"
    override fun art(c: Context, w: Int, h: Int) = WidgetArt.kcal(c, w, h, Store.kcal(c))
    override fun describe(c: Context) = Store.kcal(c).let { "${WidgetArt.fmt(abs(it.left))} kcal ${if (it.left < 0) "de más" else "restantes"}" }
}

class CardioWidget : RingWidget() {
    override val tab = "cardio"
    override fun art(c: Context, w: Int, h: Int) = WidgetArt.cardio(c, w, h, Store.cardio(c))
    override fun describe(c: Context) = Store.cardio(c).let { "${it.min} de ${it.goal} minutos de cardio" + (it.steps?.let { s -> ", ${WidgetArt.fmt(s)} pasos" } ?: "") }
}
