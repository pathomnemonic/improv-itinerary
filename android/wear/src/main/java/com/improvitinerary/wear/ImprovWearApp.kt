package com.improvitinerary.wear

import android.app.Application

/**
 * Application subclass for the Wear OS companion.
 * Holds the shared PlanRepository so the activity and the
 * listener service share one instance.
 *
 * BUILD NOTE: this file has NOT been compiled. This environment
 * has no Android SDK. It is written against the carried source
 * and the platform APIs the bundle names.
 */
class ImprovWearApp : Application() {

    lateinit var repository: PlanRepository
        private set

    override fun onCreate() {
        super.onCreate()
        repository = PlanRepository(this)
    }
}
