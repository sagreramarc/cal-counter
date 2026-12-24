package com.sagreramarc.calcounter

import android.app.Activity
import android.graphics.Color
import android.os.Bundle
import android.widget.TextView

class PrivacyActivity : Activity() {
    override fun onCreate(b: Bundle?) {
        super.onCreate(b)
        val p = (24 * resources.displayMetrics.density).toInt()
        setContentView(TextView(this).apply {
            setText(R.string.privacy_text)
            textSize = 17f
            setTextColor(Color.parseColor("#111214"))
            setPadding(p, p * 3, p, p)
        })
    }
}
