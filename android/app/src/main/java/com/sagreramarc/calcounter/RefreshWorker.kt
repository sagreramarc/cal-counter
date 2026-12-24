package com.sagreramarc.calcounter

import android.content.Context
import androidx.work.CoroutineWorker
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import java.util.concurrent.TimeUnit

/** Cada 15 minutos (el mínimo de Android) relee los pasos y repinta los widgets. */
class RefreshWorker(c: Context, p: WorkerParameters) : CoroutineWorker(c, p) {
    override suspend fun doWork(): Result {
        val health = Health(applicationContext)
        try {
            if (health.canReadInBackground()) health.read(1)
        } catch (e: Exception) {
            // Sin datos nuevos se quedan los últimos; la próxima vuelta lo reintenta.
            android.util.Log.w("CalCounter", "No se pudo leer Health Connect en segundo plano", e)
        }
        RingWidget.updateAll(applicationContext)
        return Result.success()
    }

    companion object {
        fun schedule(c: Context) {
            WorkManager.getInstance(c).enqueueUniquePeriodicWork(
                "refresh", ExistingPeriodicWorkPolicy.KEEP, PeriodicWorkRequestBuilder<RefreshWorker>(15, TimeUnit.MINUTES).build(),
            )
        }
    }
}
