package com.roost.academic.widget

import android.app.job.JobInfo
import android.app.job.JobParameters
import android.app.job.JobScheduler
import android.app.job.JobService
import android.content.BroadcastReceiver
import android.content.ComponentName
import android.content.Context
import android.os.Handler
import android.os.Looper
import android.os.PersistableBundle
import android.util.Log
import java.util.concurrent.Executors
import java.util.concurrent.Future

internal enum class JobOutcome { DONE, RETRY }

// One-shot jobs keep the receiver registration stable. Toggling it causes
// PACKAGE_CHANGED and invalidates every widget hosted by the launcher.
class WidgetJobService : JobService() {
    companion object {
        private const val TIMER = 41001
        private const val DAILY = 41002

        internal fun enqueue(ctx: Context, user: String, command: TimerCommand? = null,
                             receiver: BroadcastReceiver? = null) {
            val scheduler = ctx.getSystemService(JobScheduler::class.java)!!
            val id = if (command == null) DAILY else TIMER
            val extras = PersistableBundle().apply {
                putString("owner", user)
                if (command != null) {
                    putString("session", command.session)
                    putLong("instant", command.at)
                    putString("action", command.action.name)
                }
            }
            // Reopening the app must not restart an in-flight timer request.
            val pending = scheduler.getPendingJob(id)?.extras
            if (command != null && pending != null && pending.getString("owner") == user &&
                pending.getString("session") == command.session &&
                pending.getString("action") == command.action.name &&
                pending.getLong("instant") == command.at) return
            val job = JobInfo.Builder(id, ComponentName(ctx, WidgetJobService::class.java))
                .setExtras(extras).setPersisted(true)
            // A launcher tap can run now even when Android defers background jobs.
            // Keep the persisted job as a fallback. The worker checks the pending command identity.
            val immediate = receiver != null && command?.isTransition == true
            if (immediate) job.setMinimumLatency(15_000)
            else if (command?.isStop == true) job.setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)
            else job.setOverrideDeadline(0)
            if (scheduler.schedule(job.build()) != JobScheduler.RESULT_SUCCESS)
                Log.w("StudyTimer", "Widget job deferred: $id")
            if (immediate) {
                val result = receiver!!.goAsync()
                val main = Handler(Looper.getMainLooper())
                var finished = false
                val finish = Runnable {
                    if (!finished) result.finish()
                    finished = true
                }
                main.postDelayed(finish, 8_000)
                val app = ctx.applicationContext
                kotlin.concurrent.thread {
                    try {
                        TimerWorker(app, extras).doWork()
                    } catch (e: Exception) {
                        Log.w("StudyTimer", "Widget transition deferred: " + e.javaClass.simpleName)
                    } finally {
                        main.removeCallbacks(finish)
                        main.post(finish)
                    }
                }
            }
        }
    }

    private val main = Handler(Looper.getMainLooper())
    private val pool = Executors.newFixedThreadPool(2)
    private val running = mutableMapOf<Int, Future<*>>()

    override fun onStartJob(params: JobParameters): Boolean {
        val id = params.jobId
        lateinit var task: java.util.concurrent.FutureTask<Unit>
        task = java.util.concurrent.FutureTask<Unit> {
            val outcome = try {
                if (id == TIMER) TimerWorker(applicationContext, params.extras).doWork()
                else DailyWidgetWorker(applicationContext, params.extras).doWork()
            } catch (e: Exception) {
                Log.w("StudyTimer", "Widget job failed: " + e.javaClass.simpleName)
                JobOutcome.RETRY
            }
            main.post {
                if (running[id] === task) {
                    running.remove(id)
                    jobFinished(params, outcome == JobOutcome.RETRY)
                }
            }
        }
        running.put(id, task)?.cancel(true)
        pool.execute(task)
        return true
    }

    override fun onStopJob(params: JobParameters): Boolean {
        running.remove(params.jobId)?.cancel(true)
        return true
    }

    override fun onDestroy() {
        running.clear()
        pool.shutdownNow()
        super.onDestroy()
    }
}
