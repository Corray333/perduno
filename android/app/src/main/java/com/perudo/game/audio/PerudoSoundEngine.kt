package com.perudo.game.audio

import android.media.AudioAttributes
import android.media.AudioFormat
import android.media.AudioTrack
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlin.math.PI
import kotlin.math.exp
import kotlin.math.sin

class PerudoSoundEngine(private val scope: CoroutineScope) {
    @Volatile
    var muted: Boolean = false

    fun playDiceShake() {
        if (muted) return
        scope.launch(Dispatchers.Default) {
            val sampleRate = 22050
            val durationSec = 0.52
            val totalSamples = (sampleRate * durationSec).toInt()
            val pcm = ShortArray(totalSamples)
            val taps = listOf(0.0, 0.06, 0.12, 0.19, 0.26, 0.33, 0.41)

            for ((idx, start) in taps.withIndex()) {
                val startSample = (start * sampleRate).toInt()
                val freq = 280.0 + ((idx * 93) % 210)
                val tapLen = (0.045 * sampleRate).toInt()
                for (i in 0 until tapLen) {
                    val pos = startSample + i
                    if (pos >= totalSamples) break
                    val t = i.toDouble() / sampleRate
                    val env = exp(-t * 65.0)
                    val sample = sin(2.0 * PI * freq * t) * env * 0.25
                    val mixed = pcm[pos] + (sample * Short.MAX_VALUE).toInt()
                    pcm[pos] = mixed.coerceIn(Short.MIN_VALUE.toInt(), Short.MAX_VALUE.toInt()).toShort()
                }
            }
            playPcm(pcm, sampleRate)
        }
    }

    fun playBidPlace() = playToneSequence(listOf(520.0 to 0.07))

    fun playDudoCall() = playToneSequence(listOf(160.0 to 0.22, 110.0 to 0.20))

    fun playCalzaCall() = playToneSequence(listOf(523.25 to 0.08, 659.25 to 0.08, 783.99 to 0.16))

    fun playVictory() = playToneSequence(
        listOf(392.0 to 0.08, 523.25 to 0.08, 659.25 to 0.08, 783.99 to 0.10, 1046.5 to 0.22),
    )

    private fun playToneSequence(notes: List<Pair<Double, Double>>) {
        if (muted) return
        scope.launch(Dispatchers.Default) {
            val sampleRate = 22050
            val totalSamples = notes.sumOf { (it.second * sampleRate).toInt() }
            val pcm = ShortArray(totalSamples)
            var cursor = 0
            for ((freq, dur) in notes) {
                val len = (dur * sampleRate).toInt()
                for (i in 0 until len) {
                    val t = i.toDouble() / sampleRate
                    val env = exp(-t * 10.0)
                    val v = sin(2.0 * PI * freq * t) * env * 0.22
                    pcm[cursor + i] = (v * Short.MAX_VALUE).toInt().toShort()
                }
                cursor += len
            }
            playPcm(pcm, sampleRate)
        }
    }

    private fun playPcm(pcm: ShortArray, sampleRate: Int) {
        try {
            val bufferBytes = pcm.size * 2
            val track = AudioTrack.Builder()
                .setAudioAttributes(
                    AudioAttributes.Builder()
                        .setUsage(AudioAttributes.USAGE_GAME)
                        .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                        .build(),
                )
                .setAudioFormat(
                    AudioFormat.Builder()
                        .setEncoding(AudioFormat.ENCODING_PCM_16BIT)
                        .setSampleRate(sampleRate)
                        .setChannelMask(AudioFormat.CHANNEL_OUT_MONO)
                        .build(),
                )
                .setBufferSizeInBytes(bufferBytes)
                .setTransferMode(AudioTrack.MODE_STATIC)
                .build()
            track.write(pcm, 0, pcm.size)
            track.play()
            Thread.sleep((pcm.size * 1000L) / sampleRate + 60L)
            track.stop()
            track.release()
        } catch (_: Throwable) {
            // Ignore audio hardware issues
        }
    }
}
