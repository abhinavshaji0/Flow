package expo.modules.upilistener

import javax.crypto.Cipher
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

/** Encrypts and decrypts short strings. Pure javax.crypto, so it runs in the JVM tests too. */
class AesGcmCipher(private val key: () -> SecretKey) {
  companion object {
    private const val PREFIX = "v1:"
    private const val IV_BYTES = 12
    private const val TAG_BITS = 128
  }

  fun encrypt(plain: String): String {
    val c = Cipher.getInstance("AES/GCM/NoPadding")
    // Android Keystore keys refuse a caller-chosen IV by default, so let the
    // cipher pick one and store it in front of the ciphertext.
    c.init(Cipher.ENCRYPT_MODE, key())
    val out = c.iv + c.doFinal(plain.toByteArray(Charsets.UTF_8))
    return PREFIX + toHex(out)
  }

  /** Throws on a wrong key or tampered data (GCM authenticates the ciphertext). */
  fun decrypt(stored: String): String {
    require(stored.startsWith(PREFIX)) { "not encrypted" }
    val all = fromHex(stored.removePrefix(PREFIX))
    val c = Cipher.getInstance("AES/GCM/NoPadding")
    c.init(Cipher.DECRYPT_MODE, key(), GCMParameterSpec(TAG_BITS, all, 0, IV_BYTES))
    return String(c.doFinal(all, IV_BYTES, all.size - IV_BYTES), Charsets.UTF_8)
  }

  fun isEncrypted(stored: String) = stored.startsWith(PREFIX)

  // Hex, not java.util.Base64: that needs Android 8 and the app supports Android 7 (minSdk 24).
  private fun toHex(b: ByteArray) = b.joinToString("") { "%02x".format(it.toInt() and 0xff) }
  private fun fromHex(s: String): ByteArray {
    require(s.length % 2 == 0) { "bad hex" }
    return ByteArray(s.length / 2) { s.substring(it * 2, it * 2 + 2).toInt(16).toByte() }
  }
}

/**
 * Wraps a DraftStore so the drafts JSON and the dedupe signature (amount + payee)
 * are stored encrypted. The timestamp is left plain: it says nothing on its own.
 *
 * Used instead of androidx EncryptedSharedPreferences, which Google deprecated.
 *
 * Reads are forgiving on purpose. A value written before encryption existed is
 * read as plain text and re-written encrypted on the next change. A value that no
 * longer decrypts (the Keystore key was wiped, e.g. after a factory restore) reads
 * as empty, so the listener keeps working instead of crashing on every notification.
 */
class EncryptingDraftStore(private val inner: DraftStore, private val cipher: AesGcmCipher) : DraftStore {

  override fun getString(key: String): String? {
    val v = inner.getString(key) ?: return null
    if (!cipher.isEncrypted(v)) return v
    return try { cipher.decrypt(v) } catch (e: Exception) { null }
  }

  override fun getLong(key: String): Long = inner.getLong(key)

  override fun putAll(drafts: String, lastSig: String?, lastTime: Long?) =
    inner.putAll(cipher.encrypt(drafts), lastSig?.let(cipher::encrypt), lastTime)
}
