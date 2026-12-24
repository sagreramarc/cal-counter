package com.sagreramarc.calcounter

import android.graphics.Bitmap
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import org.junit.Assert.assertEquals
import org.junit.Test
import org.junit.runner.RunWith
import java.io.File
import java.time.LocalDate

@RunWith(AndroidJUnit4::class)
class WidgetTest {
    private val c = InstrumentationRegistry.getInstrumentation().targetContext
    private val thursday = LocalDate.of(2026, 12, 24)

    private fun save(name: String, b: Bitmap) =
        File(c.getExternalFilesDir(null), "$name.png").outputStream().use { b.compress(Bitmap.CompressFormat.PNG, 100, it) }

    @Test fun valuesFollowTheDay() {
        Store.saveWeb(c, """{"date":"2026-12-24","goal":2400,"budget":2610,"eaten":1014,"fixed":[0,0,0,0,0,300,0],"cardioMin":18,"cardioGoal":30,"stepsGoal":8000}""")
        Store.saveHealth(c, thursday, 6432, 10)
        assertEquals(Store.Kcal(1596, 2610), Store.kcal(c, thursday))
        assertEquals(Store.Cardio(28, 30, 6432, 8000), Store.cardio(c, thursday))
        // Viernes sin abrir la app: objetivo base menos las comidas fijas del viernes.
        assertEquals(Store.Kcal(2100, 2400), Store.kcal(c, thursday.plusDays(1)))
        assertEquals(Store.Cardio(0, 30, 0, 8000), Store.cardio(c, thursday.plusDays(1)))
    }

    @Test fun drawings() {
        save("w-kcal", WidgetArt.kcal(c, 160, 170, Store.Kcal(1386, 2400)))
        save("w-over", WidgetArt.kcal(c, 160, 170, Store.Kcal(-210, 2400)))
        save("w-cardio", WidgetArt.cardio(c, 160, 170, Store.Cardio(18, 30, 6432, 8000)))
        save("w-wide", WidgetArt.cardio(c, 330, 80, Store.Cardio(18, 30, 6432, 8000)))
        save("w-kcal-wide", WidgetArt.kcal(c, 330, 80, Store.Kcal(1386, 2400)))
    }
}
