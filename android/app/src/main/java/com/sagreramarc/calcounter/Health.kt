package com.sagreramarc.calcounter

import android.content.Context
import androidx.health.connect.client.HealthConnectClient
import androidx.health.connect.client.HealthConnectFeatures
import androidx.health.connect.client.aggregate.AggregateMetric
import androidx.health.connect.client.permission.HealthPermission
import androidx.health.connect.client.records.ActiveCaloriesBurnedRecord
import androidx.health.connect.client.records.DistanceRecord
import androidx.health.connect.client.records.ExerciseSessionRecord
import androidx.health.connect.client.records.StepsRecord
import androidx.health.connect.client.records.TotalCaloriesBurnedRecord
import androidx.health.connect.client.request.AggregateGroupByPeriodRequest
import androidx.health.connect.client.request.AggregateRequest
import androidx.health.connect.client.request.ReadRecordsRequest
import androidx.health.connect.client.time.TimeRangeFilter
import org.json.JSONArray
import org.json.JSONObject
import java.time.Duration
import java.time.Instant
import java.time.LocalDate
import java.time.Period
import java.time.ZoneId
import kotlin.math.roundToInt

/** Lee pasos y entrenos de Health Connect, donde Samsung Health los comparte. */
class Health(private val c: Context) {
    private val steps = HealthPermission.getReadPermission(StepsRecord::class)
    private val distance = HealthPermission.getReadPermission(DistanceRecord::class)
    private val exercise = HealthPermission.getReadPermission(ExerciseSessionRecord::class)
    private val active = HealthPermission.getReadPermission(ActiveCaloriesBurnedRecord::class)
    private val total = HealthPermission.getReadPermission(TotalCaloriesBurnedRecord::class)
    private val background = HealthPermission.PERMISSION_READ_HEALTH_DATA_IN_BACKGROUND

    val sdk get() = HealthConnectClient.getSdkStatus(c)
    private val client by lazy { HealthConnectClient.getOrCreate(c) }

    /** Permisos que pedir. El de segundo plano deja que el widget se actualice solo. */
    fun wanted(): Set<String> {
        val base = setOf(steps, distance, exercise, active, total)
        val canBackground = client.features.getFeatureStatus(HealthConnectFeatures.FEATURE_READ_HEALTH_DATA_IN_BACKGROUND) ==
            HealthConnectFeatures.FEATURE_STATUS_AVAILABLE
        return if (canBackground) base + background else base
    }

    suspend fun canReadInBackground() =
        sdk == HealthConnectClient.SDK_AVAILABLE && background in client.permissionController.getGrantedPermissions()

    /** { state, days: { "2026-12-24": { steps, dist, sessions: [...] } } } y guarda lo de hoy para el widget. */
    suspend fun read(days: Int): JSONObject {
        when (sdk) {
            HealthConnectClient.SDK_AVAILABLE -> Unit
            HealthConnectClient.SDK_UNAVAILABLE_PROVIDER_UPDATE_REQUIRED -> return JSONObject().put("state", "update")
            else -> return JSONObject().put("state", "unavailable")
        }
        val ok = client.permissionController.getGrantedPermissions()
        if (steps !in ok && exercise !in ok) return JSONObject().put("state", "no_permission")

        val today = LocalDate.now()
        val from = today.minusDays(days - 1L).atStartOfDay()
        val range = TimeRangeFilter.between(from, today.plusDays(1).atStartOfDay())
        val out = (0 until days).associate {
            today.minusDays(it.toLong()).toString() to JSONObject().put("steps", 0).put("dist", 0).put("sessions", JSONArray())
        }

        val metrics = buildSet<AggregateMetric<*>> {
            if (steps in ok) add(StepsRecord.COUNT_TOTAL)
            if (distance in ok) add(DistanceRecord.DISTANCE_TOTAL)
        }
        if (metrics.isNotEmpty()) {
            client.aggregateGroupByPeriod(AggregateGroupByPeriodRequest(metrics, range, Period.ofDays(1))).forEach { g ->
                out[g.startTime.toLocalDate().toString()]
                    ?.put("steps", g.result[StepsRecord.COUNT_TOTAL] ?: 0L)
                    ?.put("dist", (g.result[DistanceRecord.DISTANCE_TOTAL]?.inMeters ?: 0.0).roundToInt())
            }
        }
        if (exercise in ok) sessions(range).forEach { s ->
            val key = s.startTime.atZone(s.startZoneOffset ?: ZoneId.systemDefault()).toLocalDate().toString()
            val day = out[key] ?: return@forEach
            day.getJSONArray("sessions").put(
                JSONObject().put("id", s.metadata.id).put("type", cardio(s.exerciseType)).put("title", s.title ?: JSONObject.NULL)
                    .put("min", minutes(s)).put("kcal", kcal(s, ok)).put("at", s.startTime.toEpochMilli()),
            )
        }

        val now = out.getValue(today.toString())
        val list = now.getJSONArray("sessions")
        Store.saveHealth(c, today, now.getLong("steps"), (0 until list.length()).sumOf { list.getJSONObject(it).getInt("min") })
        return JSONObject().put("state", "ok").put("days", JSONObject(out as Map<*, *>))
    }

    /** Solo cardio, y sin repetir el mismo entreno si lo han guardado dos apps. */
    private suspend fun sessions(range: TimeRangeFilter): List<ExerciseSessionRecord> {
        val all = client.readRecords(ReadRecordsRequest(ExerciseSessionRecord::class, range)).records
        val kept = mutableListOf<ExerciseSessionRecord>()
        all.filter { cardio(it.exerciseType) != null && minutes(it) > 0 }
            .sortedByDescending { Duration.between(it.startTime, it.endTime) }
            .forEach { s -> if (kept.none { overlaps(it, s) }) kept += s }
        return kept.sortedBy { it.startTime }
    }

    private fun overlaps(a: ExerciseSessionRecord, b: ExerciseSessionRecord): Boolean {
        val shared = Duration.between(maxOf<Instant>(a.startTime, b.startTime), minOf<Instant>(a.endTime, b.endTime))
        return shared.seconds * 2 > Duration.between(b.startTime, b.endTime).seconds
    }

    private fun minutes(s: ExerciseSessionRecord) = (Duration.between(s.startTime, s.endTime).seconds / 60.0).roundToInt()

    /** Calorías del entreno; 0 si no hay dato (la web las estima entonces). */
    private suspend fun kcal(s: ExerciseSessionRecord, ok: Set<String>): Int {
        val range = TimeRangeFilter.between(s.startTime, s.endTime)
        suspend fun sum(m: AggregateMetric<androidx.health.connect.client.units.Energy>) =
            client.aggregate(AggregateRequest(setOf(m), range))[m]?.inKilocalories?.roundToInt() ?: 0
        val a = if (active in ok) sum(ActiveCaloriesBurnedRecord.ACTIVE_CALORIES_TOTAL) else 0
        return if (a > 0 || total !in ok) a else sum(TotalCaloriesBurnedRecord.ENERGY_TOTAL)
    }

    /** Tipo de cardio de la web (js/cardio.js), o null si no es cardio (pesas, yoga…). */
    private fun cardio(type: Int): String? = when (type) {
        ExerciseSessionRecord.EXERCISE_TYPE_WALKING -> "walk"
        ExerciseSessionRecord.EXERCISE_TYPE_RUNNING, ExerciseSessionRecord.EXERCISE_TYPE_RUNNING_TREADMILL -> "run"
        ExerciseSessionRecord.EXERCISE_TYPE_BIKING, ExerciseSessionRecord.EXERCISE_TYPE_BIKING_STATIONARY -> "bike"
        ExerciseSessionRecord.EXERCISE_TYPE_ELLIPTICAL -> "elliptical"
        ExerciseSessionRecord.EXERCISE_TYPE_SWIMMING_POOL, ExerciseSessionRecord.EXERCISE_TYPE_SWIMMING_OPEN_WATER -> "swim"
        ExerciseSessionRecord.EXERCISE_TYPE_ROWING, ExerciseSessionRecord.EXERCISE_TYPE_ROWING_MACHINE -> "row"
        ExerciseSessionRecord.EXERCISE_TYPE_STAIR_CLIMBING, ExerciseSessionRecord.EXERCISE_TYPE_STAIR_CLIMBING_MACHINE -> "stairs"
        ExerciseSessionRecord.EXERCISE_TYPE_HIGH_INTENSITY_INTERVAL_TRAINING, ExerciseSessionRecord.EXERCISE_TYPE_BOOT_CAMP -> "hiit"
        ExerciseSessionRecord.EXERCISE_TYPE_HIKING -> "hike"
        ExerciseSessionRecord.EXERCISE_TYPE_DANCING -> "dance"
        ExerciseSessionRecord.EXERCISE_TYPE_SOCCER -> "football"
        ExerciseSessionRecord.EXERCISE_TYPE_TENNIS, ExerciseSessionRecord.EXERCISE_TYPE_SQUASH,
        ExerciseSessionRecord.EXERCISE_TYPE_BADMINTON, ExerciseSessionRecord.EXERCISE_TYPE_RACQUETBALL -> "racket"
        ExerciseSessionRecord.EXERCISE_TYPE_BASKETBALL -> "basket"
        ExerciseSessionRecord.EXERCISE_TYPE_STRENGTH_TRAINING, ExerciseSessionRecord.EXERCISE_TYPE_WEIGHTLIFTING,
        ExerciseSessionRecord.EXERCISE_TYPE_CALISTHENICS, ExerciseSessionRecord.EXERCISE_TYPE_YOGA,
        ExerciseSessionRecord.EXERCISE_TYPE_PILATES, ExerciseSessionRecord.EXERCISE_TYPE_STRETCHING,
        ExerciseSessionRecord.EXERCISE_TYPE_GUIDED_BREATHING, ExerciseSessionRecord.EXERCISE_TYPE_GOLF -> null
        else -> "other"
    }
}
