package com.sagreramarc.calcounter

import android.content.Context
import org.json.JSONObject
import java.time.LocalDate

/** Lo que enseñan los widgets: los datos que manda la web y los de Health Connect. */
object Store {
    private fun prefs(c: Context) = c.getSharedPreferences("widgets", Context.MODE_PRIVATE)

    fun saveWeb(c: Context, json: String) = prefs(c).edit().putString("web", json).apply()

    fun saveHealth(c: Context, date: LocalDate, steps: Long, minutes: Int) =
        prefs(c).edit().putString("h_date", date.toString()).putLong("h_steps", steps).putInt("h_min", minutes).apply()

    data class Kcal(val left: Int, val budget: Int)
    data class Cardio(val min: Int, val goal: Int, val steps: Long?, val stepsGoal: Int)

    private fun web(c: Context) = JSONObject(prefs(c).getString("web", null) ?: "{}")

    fun kcal(c: Context, today: LocalDate = LocalDate.now()): Kcal {
        val w = web(c)
        if (w.optString("date") == today.toString()) {
            val budget = w.optInt("budget", 2000)
            return Kcal(budget - w.optInt("eaten"), budget)
        }
        // Día nuevo sin abrir la app: solo cuentan las comidas fijas de hoy (0 = domingo).
        val goal = w.optInt("goal", 2000)
        val fixed = w.optJSONArray("fixed")?.optInt(today.dayOfWeek.value % 7) ?: 0
        return Kcal(goal - fixed, goal)
    }

    fun cardio(c: Context, today: LocalDate = LocalDate.now()): Cardio {
        val w = web(c)
        val p = prefs(c)
        val synced = p.getString("h_date", null)
        val manual = if (w.optString("date") == today.toString()) w.optInt("cardioMin") else 0
        val health = if (synced == today.toString()) p.getInt("h_min", 0) else 0
        val steps = if (synced == null) null else if (synced == today.toString()) p.getLong("h_steps", 0) else 0L
        return Cardio(manual + health, w.optInt("cardioGoal", 30).coerceAtLeast(1), steps, w.optInt("stepsGoal", 8000).coerceAtLeast(1))
    }
}
