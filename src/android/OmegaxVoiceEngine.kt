package com.omegax.ai.voice

import android.content.Context
import android.content.Intent
import android.media.AudioAttributes
import android.media.AudioFocusRequest
import android.media.AudioManager
import android.os.Build
import android.os.Bundle
import android.speech.RecognitionListener
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import android.speech.tts.TextToSpeech
import android.speech.tts.UtteranceProgressListener
import android.webkit.JavascriptInterface
import android.webkit.WebView
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import org.json.JSONArray
import org.json.JSONObject
import java.util.Locale
import java.util.UUID

/**
 * 10 distinct OMEGAX Voice Modes matching the bilingual Hindi / Hinglish / English engine.
 */
enum class OmegaxVoiceMod(
    val id: String,
    val displayName: String,
    val hindiName: String,
    val preferredLocale: String,
    val speechRate: Float,
    val pitch: Float,
    val preferFemaleVoice: Boolean
) {
    NATURAL_ASSISTANT("natural_assistant", "Natural Conversational Voice", "सहज संवाद वॉइस", "en-IN", 1.00f, 1.00f, true),
    HINDI_SAATHI("hindi_saathi", "Energetic Voice", "ऊर्जावान हिंदी साथी", "hi-IN", 1.12f, 1.06f, false),
    HINGLISH_BUDDY("hinglish_buddy", "Friendly Voice", "दोस्ताना हिंग्लिश वॉइस", "hi-IN", 1.05f, 1.04f, true),
    NEWS_ANCHOR("news_anchor", "News Voice", "समाचार प्रसारण वॉइस", "hi-IN", 1.06f, 0.96f, true),
    TEACHER_TUTOR("teacher_tutor", "Teacher Voice", "शिक्षक एवं मार्गदर्शक वॉइस", "en-IN", 0.90f, 0.98f, false),
    TRANSLATOR_BRIDGE("translator_bridge", "Assistant Voice", "स्मार्ट असिस्टेंट व अनुवादक", "hi-IN", 1.00f, 1.00f, false),
    EXECUTIVE_BRIEF("executive_brief", "Professional Voice", "प्रोफेशनल एवं संक्षिप्त वॉइस", "en-IN", 1.06f, 0.95f, true),
    STORYTELLER_CALM("storyteller_calm", "Storytelling Voice", "भावपूर्ण कथावाचक वॉइस", "hi-IN", 0.88f, 0.94f, false),
    CODER_ARCHITECT("coder_architect", "Deep Voice", "गंभीर एवं गहन वॉइस", "en-US", 0.94f, 0.85f, false),
    FOCUS_WHISPER("focus_whisper", "Soft Voice", "सौम्य एवं शांत वॉइस", "hi-IN", 0.86f, 1.04f, true);

    companion object {
        fun fromId(rawId: String?): OmegaxVoiceMod {
            if (rawId.isNullOrBlank()) return NATURAL_ASSISTANT
            return values().firstOrNull { it.id == rawId } ?: NATURAL_ASSISTANT
        }
    }
}

enum class VoicePipelineState {
    IDLE,
    LISTENING,
    PROCESSING,
    SPEAKING,
    ERROR
}

data class VoiceInteractionSnapshot(
    val state: VoicePipelineState = VoicePipelineState.IDLE,
    val activeMod: OmegaxVoiceMod = OmegaxVoiceMod.NATURAL_ASSISTANT,
    val detectedLanguage: String = "english",
    val activeLocale: String = "en-IN",
    val partialTranscript: String = "",
    val finalTranscript: String = "",
    val rmsDb: Float = 0f,
    val errorMessage: String? = null
)

/**
 * Lightweight on-device Hindi / Hinglish / English NLP & voice-mode detector
 * aligned with server-side voiceNlpEngine.ts.
 */
object BilingualVoiceNlpProcessor {

    private val DEVANAGARI_REGEX = Regex("[\\u0900-\\u097F]")
    private val HINGLISH_MARKERS = setOf(
        "kya", "hai", "hain", "hoon", "ho", "kaise", "kaisa", "kaisi", "kaun", "kab", "kahan",
        "kyun", "mera", "meri", "mere", "tum", "aap", "aapka", "batao", "samjhao", "likho",
        "banao", "karo", "karna", "chahiye", "nahi", "haan", "theek", "accha", "badhiya",
        "anuvaad", "anuvad", "bhasha", "lagao", "badlo", "bolo", "dheere", "tez", "ruko", "shukriya"
    )

    data class ProcessedUtterance(
        val normalizedText: String,
        val detectedLanguage: String,
        val preferredTtsLocale: String,
        val switchedVoiceMod: OmegaxVoiceMod?,
        val isTranslationRequest: Boolean
    )

    fun processUtterance(rawTranscript: String, currentMod: OmegaxVoiceMod): ProcessedUtterance {
        var clean = rawTranscript.replace(Regex("\\s+"), " ").trim()
        clean = clean
            .replace(Regex("\\b(?:omega\\s*x|omegha\\s*x|ओमेगा\\s*एक्स|ओमेगाक्स)\\b", RegexOption.IGNORE_CASE), "OMEGAX")
            .replace(Regex("\\b(?:hinglis|hingish)\\b", RegexOption.IGNORE_CASE), "Hinglish")

        val detectedLanguage = detectLanguage(clean)
        val switchedMod = detectVoiceModSwitch(clean)
        val isTranslation = Regex(
            "\\b(translate|translation|anuvad|anuvaad)\\b|अनुवाद|(?:hindi|english|hinglish|हिंदी|अंग्रेजी|इंग्लिश)\\s+(?:mein|में)",
            RegexOption.IGNORE_CASE
        ).containsMatchIn(clean) || currentMod == OmegaxVoiceMod.TRANSLATOR_BRIDGE

        val preferredLocale = when (detectedLanguage) {
            "hindi", "hinglish" -> "hi-IN"
            else -> if (currentMod.preferredLocale == "en-US") "en-US" else "en-IN"
        }

        return ProcessedUtterance(
            normalizedText = clean,
            detectedLanguage = detectedLanguage,
            preferredTtsLocale = preferredLocale,
            switchedVoiceMod = switchedMod,
            isTranslationRequest = isTranslation
        )
    }

    fun detectLanguage(text: String): String {
        if (DEVANAGARI_REGEX.containsMatchIn(text)) {
            return "hindi"
        }
        val tokens = text.lowercase(Locale.ROOT)
            .replace(Regex("[^a-z0-9\\s]"), " ")
            .split(Regex("\\s+"))
            .filter { it.isNotBlank() }
        val markerHits = tokens.count { it in HINGLISH_MARKERS }
        return if (markerHits >= 2 || (tokens.size <= 4 && markerHits >= 1)) "hinglish" else "english"
    }

    fun detectVoiceModSwitch(text: String): OmegaxVoiceMod? {
        val lower = text.lowercase(Locale.ROOT)
        val hasCue = Regex(
            "\\b(voice\\s*mod|voice\\s*mode|mode|mod|voice|aawaz|awaz|lagao|badlo|switch|activate)\\b|मोड|आवाज़|वॉइस|लगाओ|बदलो",
            RegexOption.IGNORE_CASE
        ).containsMatchIn(lower)
        if (!hasCue) return null

        return when {
            lower.contains("energetic") || lower.contains("hindi") || lower.contains("saathi") || lower.contains("हिंदी") -> OmegaxVoiceMod.HINDI_SAATHI
            lower.contains("friendly") || lower.contains("hinglish") || lower.contains("buddy") || lower.contains("dost") -> OmegaxVoiceMod.HINGLISH_BUDDY
            lower.contains("news") || lower.contains("anchor") || lower.contains("समाचार") -> OmegaxVoiceMod.NEWS_ANCHOR
            lower.contains("teacher") || lower.contains("tutor") || lower.contains("guru") || lower.contains("शिक्षक") || lower.contains("गुरु") -> OmegaxVoiceMod.TEACHER_TUTOR
            lower.contains("assistant") || lower.contains("translat") || lower.contains("anuvad") || lower.contains("anuvaad") || lower.contains("अनुवाद") -> OmegaxVoiceMod.TRANSLATOR_BRIDGE
            lower.contains("professional") || lower.contains("executive") || lower.contains("brief") || lower.contains("pro") -> OmegaxVoiceMod.EXECUTIVE_BRIEF
            lower.contains("story") || lower.contains("kahani") || lower.contains("katha") || lower.contains("कहानी") -> OmegaxVoiceMod.STORYTELLER_CALM
            lower.contains("deep") || lower.contains("coder") || lower.contains("code") || lower.contains("architect") || lower.contains("गंभीर") -> OmegaxVoiceMod.CODER_ARCHITECT
            lower.contains("soft") || lower.contains("focus") || lower.contains("whisper") || lower.contains("dheema") || lower.contains("शांत") -> OmegaxVoiceMod.FOCUS_WHISPER
            lower.contains("natural") || lower.contains("conversational") || lower.contains("default") || lower.contains("normal") -> OmegaxVoiceMod.NATURAL_ASSISTANT
            else -> null
        }
    }

    fun stripMarkdownForSpeech(markdown: String): String {
        return markdown
            .replace(Regex("```[\\s\\S]*?```"), " Code snippet omitted. ")
            .replace(Regex("https?://\\S+"), "")
            .replace(Regex("^#{1,6}\\s+", RegexOption.MULTILINE), "")
            .replace(Regex("[*_`~>]"), "")
            .replace(Regex("\\s{2,}"), " ")
            .trim()
    }
}

/**
 * Coordinates Android SpeechRecognizer (STT) and TextToSpeech (TTS) with clean audio focus
 * management, Hindi/Hinglish/English locale routing, and lifecycle-safe coroutines.
 */
class OmegaxVoiceEngine(
    private val context: Context,
    private val onTranscriptReady: (BilingualVoiceNlpProcessor.ProcessedUtterance) -> Unit = {}
) {
    private val appContext = context.applicationContext
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)
    private val audioManager = appContext.getSystemService(Context.AUDIO_SERVICE) as AudioManager

    private val _snapshot = MutableStateFlow(VoiceInteractionSnapshot())
    val snapshot: StateFlow<VoiceInteractionSnapshot> = _snapshot.asStateFlow()

    private var speechRecognizer: SpeechRecognizer? = null
    private var textToSpeech: TextToSpeech? = null
    private var isTtsReady = false
    private var audioFocusRequest: AudioFocusRequest? = null
    private var activeLocaleTag: String = OmegaxVoiceMod.NATURAL_ASSISTANT.preferredLocale

    init {
        initializeTextToSpeech()
    }

    private fun initializeTextToSpeech() {
        textToSpeech = TextToSpeech(appContext) { status ->
            isTtsReady = status == TextToSpeech.SUCCESS
            if (isTtsReady) {
                applyVoiceModToTts(_snapshot.value.activeMod, activeLocaleTag)
                textToSpeech?.setOnUtteranceProgressListener(object : UtteranceProgressListener() {
                    override fun onStart(utteranceId: String?) {
                        _snapshot.value = _snapshot.value.copy(state = VoicePipelineState.SPEAKING, errorMessage = null)
                    }

                    override fun onDone(utteranceId: String?) {
                        releaseAudioFocus()
                        _snapshot.value = _snapshot.value.copy(state = VoicePipelineState.IDLE)
                    }

                    @Deprecated("Deprecated in Java")
                    override fun onError(utteranceId: String?) {
                        releaseAudioFocus()
                        _snapshot.value = _snapshot.value.copy(
                            state = VoicePipelineState.ERROR,
                            errorMessage = "TextToSpeech playback failed."
                        )
                    }

                    override fun onError(utteranceId: String?, errorCode: Int) {
                        releaseAudioFocus()
                        _snapshot.value = _snapshot.value.copy(
                            state = VoicePipelineState.ERROR,
                            errorMessage = "TextToSpeech error code $errorCode."
                        )
                    }
                })
            }
        }
    }

    fun setVoiceMod(mod: OmegaxVoiceMod) {
        activeLocaleTag = mod.preferredLocale
        _snapshot.value = _snapshot.value.copy(
            activeMod = mod,
            activeLocale = mod.preferredLocale,
            errorMessage = null
        )
        if (isTtsReady) {
            applyVoiceModToTts(mod, mod.preferredLocale)
        }
    }

    fun startListening(localeOverride: String? = null) {
        scope.launch {
            if (!SpeechRecognizer.isRecognitionAvailable(appContext)) {
                _snapshot.value = _snapshot.value.copy(
                    state = VoicePipelineState.ERROR,
                    errorMessage = "Speech recognition service is unavailable on this Android device."
                )
                return@launch
            }

            stopSpeaking()
            requestAudioFocusForVoice()

            val targetLocale = localeOverride ?: _snapshot.value.activeMod.preferredLocale
            activeLocaleTag = targetLocale

            speechRecognizer?.destroy()
            speechRecognizer = SpeechRecognizer.createSpeechRecognizer(appContext).apply {
                setRecognitionListener(createRecognitionListener())
            }

            val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
                putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
                putExtra(RecognizerIntent.EXTRA_LANGUAGE, targetLocale)
                putExtra(RecognizerIntent.EXTRA_LANGUAGE_PREFERENCE, targetLocale)
                // Enable Hindi + English mixed recognition hints where supported
                putExtra("android.speech.extra.EXTRA_ADDITIONAL_LANGUAGES", arrayOf("hi-IN", "en-IN", "en-US"))
                putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true)
                putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 3)
            }

            _snapshot.value = _snapshot.value.copy(
                state = VoicePipelineState.LISTENING,
                activeLocale = targetLocale,
                partialTranscript = "",
                errorMessage = null
            )
            speechRecognizer?.startListening(intent)
        }
    }

    fun stopListening() {
        scope.launch {
            speechRecognizer?.stopListening()
            if (_snapshot.value.state == VoicePipelineState.LISTENING) {
                _snapshot.value = _snapshot.value.copy(state = VoicePipelineState.PROCESSING)
            }
        }
    }

    fun speak(
        rawText: String,
        localeTag: String? = null,
        rateOverride: Float? = null,
        pitchOverride: Float? = null,
        modOverride: OmegaxVoiceMod? = null
    ) {
        scope.launch {
            val mod = modOverride ?: _snapshot.value.activeMod
            val cleanText = BilingualVoiceNlpProcessor.stripMarkdownForSpeech(rawText)
            if (cleanText.isBlank() || !isTtsReady) {
                return@launch
            }

            val resolvedLocale = localeTag ?: run {
                val detected = BilingualVoiceNlpProcessor.detectLanguage(cleanText)
                if (detected == "hindi" || detected == "hinglish") "hi-IN" else mod.preferredLocale
            }

            requestAudioFocusForVoice()
            applyVoiceModToTts(mod, resolvedLocale, rateOverride, pitchOverride)

            // Split long responses safely below Android's TextToSpeech max utterance limit (~3800 chars)
            val chunks = splitIntoSpeechChunks(cleanText, 900)
            chunks.forEachIndexed { idx, chunk ->
                val queueMode = if (idx == 0) TextToSpeech.QUEUE_FLUSH else TextToSpeech.QUEUE_ADD
                val utteranceId = "omegax-utt-${UUID.randomUUID()}"
                textToSpeech?.speak(chunk, queueMode, null, utteranceId)
            }
        }
    }

    fun stopSpeaking() {
        textToSpeech?.stop()
        releaseAudioFocus()
        if (_snapshot.value.state == VoicePipelineState.SPEAKING) {
            _snapshot.value = _snapshot.value.copy(state = VoicePipelineState.IDLE)
        }
    }

    fun release() {
        speechRecognizer?.destroy()
        speechRecognizer = null
        textToSpeech?.stop()
        textToSpeech?.shutdown()
        textToSpeech = null
        releaseAudioFocus()
        scope.cancel()
    }

    private fun applyVoiceModToTts(
        mod: OmegaxVoiceMod,
        localeTag: String,
        rateOverride: Float? = null,
        pitchOverride: Float? = null
    ) {
        val tts = textToSpeech ?: return
        val locale = Locale.forLanguageTag(localeTag)
        val availability = tts.isLanguageAvailable(locale)
        if (availability >= TextToSpeech.LANG_AVAILABLE) {
            tts.language = locale
        } else {
            tts.language = Locale.forLanguageTag("en-IN")
        }

        // Select best matching system voice for locale and mode tone when available
        val matchingVoice = tts.voices
            ?.filter { it.locale.language.equals(locale.language, ignoreCase = true) }
            ?.sortedByDescending { voice ->
                var score = 0
                if (voice.locale.country.equals(locale.country, ignoreCase = true)) score += 4
                if (!voice.isNetworkConnectionRequired) score += 1
                val voiceName = voice.name.lowercase(Locale.ROOT)
                val looksFemale = voiceName.contains("female") || voiceName.contains("-f-") || voiceName.contains("in-x-end")
                if (mod.preferFemaleVoice && looksFemale) score += 2
                score
            }
            ?.firstOrNull()
        if (matchingVoice != null) {
            tts.voice = matchingVoice
        }

        tts.setSpeechRate((rateOverride ?: mod.speechRate).coerceIn(0.6f, 1.5f))
        tts.setPitch((pitchOverride ?: mod.pitch).coerceIn(0.75f, 1.4f))
    }

    private fun createRecognitionListener(): RecognitionListener = object : RecognitionListener {
        override fun onReadyForSpeech(params: Bundle?) {
            _snapshot.value = _snapshot.value.copy(state = VoicePipelineState.LISTENING, errorMessage = null)
        }

        override fun onBeginningOfSpeech() {
            _snapshot.value = _snapshot.value.copy(state = VoicePipelineState.LISTENING)
        }

        override fun onRmsChanged(rmsdB: Float) {
            _snapshot.value = _snapshot.value.copy(rmsDb = rmsdB)
        }

        override fun onBufferReceived(buffer: ByteArray?) {
            // Raw PCM frames handled internally by SpeechRecognizer
        }

        override fun onEndOfSpeech() {
            _snapshot.value = _snapshot.value.copy(state = VoicePipelineState.PROCESSING)
        }

        override fun onError(error: Int) {
            releaseAudioFocus()
            val message = when (error) {
                SpeechRecognizer.ERROR_AUDIO -> "Audio recording error on microphone."
                SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS -> "Microphone permission required (RECORD_AUDIO)."
                SpeechRecognizer.ERROR_NETWORK, SpeechRecognizer.ERROR_NETWORK_TIMEOUT -> "Speech recognition network error."
                SpeechRecognizer.ERROR_NO_MATCH, SpeechRecognizer.ERROR_SPEECH_TIMEOUT -> "No speech detected. Tap mic to speak again."
                SpeechRecognizer.ERROR_RECOGNIZER_BUSY -> "Speech recognizer is busy; retrying shortly."
                else -> "Speech recognition stopped (code $error)."
            }
            _snapshot.value = _snapshot.value.copy(
                state = VoicePipelineState.ERROR,
                errorMessage = message
            )
        }

        override fun onResults(results: Bundle?) {
            releaseAudioFocus()
            val candidates = results?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION).orEmpty()
            val topTranscript = candidates.firstOrNull().orEmpty()
            if (topTranscript.isBlank()) {
                _snapshot.value = _snapshot.value.copy(state = VoicePipelineState.IDLE, partialTranscript = "")
                return
            }

            val processed = BilingualVoiceNlpProcessor.processUtterance(topTranscript, _snapshot.value.activeMod)
            if (processed.switchedVoiceMod != null) {
                setVoiceMod(processed.switchedVoiceMod)
            }

            _snapshot.value = _snapshot.value.copy(
                state = VoicePipelineState.IDLE,
                detectedLanguage = processed.detectedLanguage,
                activeLocale = processed.preferredTtsLocale,
                partialTranscript = "",
                finalTranscript = processed.normalizedText,
                errorMessage = null
            )
            onTranscriptReady(processed)
        }

        override fun onPartialResults(partialResults: Bundle?) {
            val partial = partialResults
                ?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)
                ?.firstOrNull()
                .orEmpty()
            if (partial.isNotBlank()) {
                _snapshot.value = _snapshot.value.copy(partialTranscript = partial)
            }
        }

        override fun onEvent(eventType: Int, params: Bundle?) {
            // Reserved for OEM speech events
        }
    }

    private fun requestAudioFocusForVoice() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val focusReq = AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT_MAY_DUCK)
                .setAudioAttributes(
                    AudioAttributes.Builder()
                        .setUsage(AudioAttributes.USAGE_ASSISTANT)
                        .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
                        .build()
                )
                .setAcceptsDelayedFocusGain(false)
                .build()
            audioFocusRequest = focusReq
            audioManager.requestAudioFocus(focusReq)
        } else {
            @Suppress("DEPRECATION")
            audioManager.requestAudioFocus(
                null,
                AudioManager.STREAM_MUSIC,
                AudioManager.AUDIOFOCUS_GAIN_TRANSIENT_MAY_DUCK
            )
        }
    }

    private fun releaseAudioFocus() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            audioFocusRequest?.let { audioManager.abandonAudioFocusRequest(it) }
            audioFocusRequest = null
        }
    }

    private fun splitIntoSpeechChunks(text: String, maxChars: Int): List<String> {
        if (text.length <= maxChars) return listOf(text)
        val chunks = mutableListOf<String>()
        var cursor = 0
        while (cursor < text.length) {
            val end = (cursor + maxChars).coerceAtMost(text.length)
            if (end == text.length) {
                chunks.add(text.substring(cursor).trim())
                break
            }
            val sentenceBreak = text.lastIndexOfAny(charArrayOf('.', '?', '!', '।'), end)
            val splitAt = if (sentenceBreak > cursor + maxChars / 2) sentenceBreak + 1 else end
            chunks.add(text.substring(cursor, splitAt).trim())
            cursor = splitAt
        }
        return chunks.filter { it.isNotBlank() }
    }
}

/**
 * WebView JavascriptInterface bridge (`window.OmegaxAndroidVoice`) connecting the OMEGAX
 * Web HUD seamlessly to native Android SpeechRecognizer & TextToSpeech.
 */
class OmegaxAndroidVoiceBridge(
    private val voiceEngine: OmegaxVoiceEngine,
    private val webView: WebView
) {
    private val mainScope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)

    @JavascriptInterface
    fun isAvailable(): Boolean = true

    @JavascriptInterface
    fun startListening(locale: String) {
        voiceEngine.startListening(locale.ifBlank { null })
    }

    @JavascriptInterface
    fun stopListening() {
        voiceEngine.stopListening()
    }

    @JavascriptInterface
    fun speak(text: String, locale: String, rate: Float, pitch: Float, voiceModId: String) {
        val mod = OmegaxVoiceMod.fromId(voiceModId)
        voiceEngine.speak(
            rawText = text,
            localeTag = locale.ifBlank { mod.preferredLocale },
            rateOverride = rate,
            pitchOverride = pitch,
            modOverride = mod
        )
    }

    @JavascriptInterface
    fun stopSpeaking() {
        voiceEngine.stopSpeaking()
    }

    @JavascriptInterface
    fun setVoiceMod(voiceModId: String) {
        voiceEngine.setVoiceMod(OmegaxVoiceMod.fromId(voiceModId))
    }

    @JavascriptInterface
    fun getVoiceModsJson(): String {
        val array = JSONArray()
        OmegaxVoiceMod.values().forEach { mod ->
            array.put(
                JSONObject().apply {
                    put("id", mod.id)
                    put("name", mod.displayName)
                    put("hindiName", mod.hindiName)
                    put("preferredLocale", mod.preferredLocale)
                    put("speed", mod.speechRate.toDouble())
                    put("pitch", mod.pitch.toDouble())
                }
            )
        }
        return array.toString()
    }

    fun emitTranscriptToWebView(transcript: String, detectedLanguage: String) {
        val payload = JSONObject().apply {
            put("transcript", transcript)
            put("language", detectedLanguage)
        }.toString()
        mainScope.launch {
            webView.evaluateJavascript(
                "window.dispatchEvent(new CustomEvent('omegax-android-voice-result', { detail: $payload }));",
                null
            )
        }
    }

    fun dispose() {
        mainScope.cancel()
    }
}
