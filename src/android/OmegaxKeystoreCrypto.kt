package com.omegax.ai.security

import android.content.Context
import android.content.SharedPreferences
import android.os.Build
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import java.security.KeyStore
import java.security.SecureRandom
import java.util.Arrays
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

/**
 * OMEGAX Android Keystore & SQLCipher Passphrase Manager
 *
 * Generates a 256-bit cryptographically random SQLCipher database key on first launch,
 * wraps it with an AndroidKeyStore hardware-backed AES-256-GCM master key (StrongBox when
 * available), and persists only the wrapped ciphertext + IV in MODE_PRIVATE storage.
 * Raw passphrase bytes are wiped from heap memory immediately after configuring SQLCipher.
 */
class OmegaxKeystorePassphraseManager(
    context: Context,
    private val prefsName: String = "omegax_keystore_vault",
    private val keyAlias: String = "omegax_sqlcipher_master_v1"
) {
    private val appContext = context.applicationContext
    private val prefs: SharedPreferences =
        appContext.getSharedPreferences(prefsName, Context.MODE_PRIVATE)

    companion object {
        private const val ANDROID_KEYSTORE = "AndroidKeyStore"
        private const val AES_GCM_TRANSFORMATION = "AES/GCM/NoPadding"
        private const val GCM_TAG_BITS = 128
        private const val GCM_IV_BYTES = 12
        private const val PASSPHRASE_BYTES = 32
        private const val PREF_WRAPPED_KEY = "wrapped_db_passphrase_v1"
        private const val PREF_WRAPPED_IV = "wrapped_db_passphrase_iv_v1"
        private const val FIELD_PREFIX = "v1"
    }

    @Synchronized
    fun getOrCreateDatabasePassphrase(): ByteArray {
        val existingCipherB64 = prefs.getString(PREF_WRAPPED_KEY, null)
        val existingIvB64 = prefs.getString(PREF_WRAPPED_IV, null)

        if (!existingCipherB64.isNullOrBlank() && !existingIvB64.isNullOrBlank()) {
            val iv = Base64.decode(existingIvB64, Base64.NO_WRAP)
            val ciphertext = Base64.decode(existingCipherB64, Base64.NO_WRAP)
            return unwrapBytes(iv, ciphertext)
        }

        val freshPassphrase = ByteArray(PASSPHRASE_BYTES)
        SecureRandom().nextBytes(freshPassphrase)
        val (iv, ciphertext) = wrapBytes(freshPassphrase)
        prefs.edit()
            .putString(PREF_WRAPPED_IV, Base64.encodeToString(iv, Base64.NO_WRAP))
            .putString(PREF_WRAPPED_KEY, Base64.encodeToString(ciphertext, Base64.NO_WRAP))
            .apply()
        return freshPassphrase
    }

    @Synchronized
    fun rotateDatabasePassphrase(onRekey: (oldPassphrase: ByteArray, newPassphrase: ByteArray) -> Unit) {
        val current = getOrCreateDatabasePassphrase()
        val replacement = ByteArray(PASSPHRASE_BYTES)
        SecureRandom().nextBytes(replacement)
        try {
            onRekey(current, replacement)
            val (iv, ciphertext) = wrapBytes(replacement)
            prefs.edit()
                .putString(PREF_WRAPPED_IV, Base64.encodeToString(iv, Base64.NO_WRAP))
                .putString(PREF_WRAPPED_KEY, Base64.encodeToString(ciphertext, Base64.NO_WRAP))
                .apply()
        } finally {
            zeroize(current)
            zeroize(replacement)
        }
    }

    fun encryptField(plaintext: String): String {
        val (iv, ciphertext) = wrapBytes(plaintext.toByteArray(Charsets.UTF_8))
        val ivB64 = Base64.encodeToString(iv, Base64.NO_WRAP)
        val dataB64 = Base64.encodeToString(ciphertext, Base64.NO_WRAP)
        return "$FIELD_PREFIX:$ivB64:$dataB64"
    }

    fun decryptField(encodedPayload: String): String {
        val parts = encodedPayload.split(":")
        if (parts.size != 3 || parts[0] != FIELD_PREFIX) {
            return encodedPayload
        }
        val iv = Base64.decode(parts[1], Base64.NO_WRAP)
        val ciphertext = Base64.decode(parts[2], Base64.NO_WRAP)
        val plainBytes = unwrapBytes(iv, ciphertext)
        return try {
            String(plainBytes, Charsets.UTF_8)
        } finally {
            zeroize(plainBytes)
        }
    }

    @Synchronized
    fun wipePassphraseAndMasterKey() {
        prefs.edit().clear().apply()
        val keyStore = KeyStore.getInstance(ANDROID_KEYSTORE).apply { load(null) }
        if (keyStore.containsAlias(keyAlias)) {
            keyStore.deleteEntry(keyAlias)
        }
    }

    fun hasProvisionedKey(): Boolean {
        return !prefs.getString(PREF_WRAPPED_KEY, null).isNullOrBlank()
    }

    fun zeroize(bytes: ByteArray?) {
        if (bytes != null) {
            Arrays.fill(bytes, 0.toByte())
        }
    }

    private fun wrapBytes(plaintext: ByteArray): Pair<ByteArray, ByteArray> {
        val cipher = Cipher.getInstance(AES_GCM_TRANSFORMATION)
        cipher.init(Cipher.ENCRYPT_MODE, getOrCreateMasterKey())
        val iv = cipher.iv
        val ciphertext = cipher.doFinal(plaintext)
        return iv to ciphertext
    }

    private fun unwrapBytes(iv: ByteArray, ciphertext: ByteArray): ByteArray {
        require(iv.size == GCM_IV_BYTES) { "Invalid AES-GCM IV length" }
        val cipher = Cipher.getInstance(AES_GCM_TRANSFORMATION)
        val spec = GCMParameterSpec(GCM_TAG_BITS, iv)
        cipher.init(Cipher.DECRYPT_MODE, getOrCreateMasterKey(), spec)
        return cipher.doFinal(ciphertext)
    }

    private fun getOrCreateMasterKey(): SecretKey {
        val keyStore = KeyStore.getInstance(ANDROID_KEYSTORE).apply { load(null) }
        val existing = keyStore.getKey(keyAlias, null) as? SecretKey
        if (existing != null) return existing

        val keyGenerator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, ANDROID_KEYSTORE)
        val builder = KeyGenParameterSpec.Builder(
            keyAlias,
            KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT
        )
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
            .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
            .setKeySize(256)
            .setRandomizedEncryptionRequired(true)

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            try {
                builder.setIsStrongBoxBacked(true)
                keyGenerator.init(builder.build())
                return keyGenerator.generateKey()
            } catch (_: Exception) {
                // Device lacks StrongBox HSM; fall back to TEE-backed AndroidKeyStore
                builder.setIsStrongBoxBacked(false)
            }
        }

        keyGenerator.init(builder.build())
        return keyGenerator.generateKey()
    }
}
