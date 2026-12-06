package expo.modules.upilistener

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import java.security.KeyStore
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey

/** AES-256 key that lives in Android Keystore and never leaves it. */
object KeystoreKey {
  private const val ALIAS = "richdad_upi_queue_v1"

  @Volatile private var cached: SecretKey? = null

  fun get(): SecretKey = cached ?: synchronized(this) {
    cached ?: loadOrCreate().also { cached = it }
  }

  private fun loadOrCreate(): SecretKey {
    val ks = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
    (ks.getEntry(ALIAS, null) as? KeyStore.SecretKeyEntry)?.let { return it.secretKey }
    val gen = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore")
    gen.init(
      KeyGenParameterSpec.Builder(ALIAS, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
        .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
        .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
        .setKeySize(256)
        // No user-authentication requirement: the listener must work while the phone is locked.
        .build()
    )
    return gen.generateKey()
  }

  /** The draft store both the listener and the JS module must use. */
  fun draftStore(context: Context): DraftStore =
    EncryptingDraftStore(SharedPrefsDraftStore(context), AesGcmCipher { get() })
}
