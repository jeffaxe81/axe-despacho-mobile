package com.axesistemas.axedespacho;

import android.content.Context;
import android.content.SharedPreferences;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;

import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import java.util.Arrays;

import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

/**
 * Native-only preparation for an eventual secure credential store.
 * No Capacitor @PluginMethod exposes read/write of credential material.
 * No operational session is created by the current APK.
 *
 * Only an audited trusted native token exchange may ever call the package-
 * private storeTrustedNativeOnly/readTrustedNativeOnly methods.
 */
final class AxeNativeSessionVault {
    private static final String KEYSTORE = "AndroidKeyStore";
    private static final String KEY_ALIAS = "axe_despacho_native_session_v1";
    private static final String PREFS = "axe_despacho_native_session_cipher_v1";
    private static final String IV_KEY = "iv";
    private static final String CIPHER_KEY = "cipher";
    private static final int IV_BYTES = 12;
    private static final int GCM_TAG_BITS = 128;
    private static final int MAX_MATERIAL_BYTES = 8192;
    private static final int TAG_BYTES = GCM_TAG_BITS / 8;

    private AxeNativeSessionVault() {}

    private static SharedPreferences preferences(Context context) {
        return context.getApplicationContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    private static SecretKey key(boolean create) throws Exception {
        KeyStore store = KeyStore.getInstance(KEYSTORE);
        store.load(null);
        KeyStore.Entry existing = store.getEntry(KEY_ALIAS, null);
        if (existing instanceof KeyStore.SecretKeyEntry) {
            return ((KeyStore.SecretKeyEntry) existing).getSecretKey();
        }
        if (existing != null || !create) throw new IllegalStateException("Chave do dispositivo não encontrada.");
        KeyGenerator generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, KEYSTORE);
        generator.init(new KeyGenParameterSpec.Builder(
                KEY_ALIAS, KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .setKeySize(256)
                .build());
        return generator.generateKey();
    }

    /**
     * The input is strictly a trusted native result. Never accept a token
     * received via JavaScript, localStorage, a Capacitor call or a deep link.
     * Ciphertext is AES-256-GCM with an independent random IV per write.
     */
    static synchronized void storeTrustedNativeOnly(Context context, byte[] material) throws Exception {
        if (material == null || material.length == 0 || material.length > MAX_MATERIAL_BYTES)
            throw new IllegalArgumentException("Credencial nativa inválida.");
        byte[] copy = Arrays.copyOf(material, material.length);
        try {
            // Android Keystore requires provider-generated randomized IVs for encryption.
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.ENCRYPT_MODE, key(true));
            byte[] iv = cipher.getIV();
            if (iv == null || iv.length != IV_BYTES)
                throw new IllegalStateException("IV de sessão inválido.");
            // AAD binds ciphertext to this app and to the vault protocol version.
            cipher.updateAAD("com.axesistemas.axedespacho:session:v1".getBytes(StandardCharsets.US_ASCII));
            byte[] encrypted = cipher.doFinal(copy);
            boolean persisted = preferences(context).edit()
                .putString(IV_KEY, Base64.encodeToString(iv, Base64.NO_WRAP))
                .putString(CIPHER_KEY, Base64.encodeToString(encrypted, Base64.NO_WRAP))
                .commit();
            Arrays.fill(encrypted, (byte) 0);
            if (!persisted) {
                clear(context);
                throw new IllegalStateException("Falha ao salvar sessão nativa.");
            }
        } finally {
            Arrays.fill(copy, (byte) 0);
        }
    }

    /** F132: native-only typed session envelope. No WebView exposure.
     * The wall clock is an extra local rejection gate, never a replacement
     * for server-side revocation/expiration checks on every request.
     */
    static synchronized void storeExchangeSession(Context context,AxeNativeHttpsExchange.Session session,long now) throws Exception {
        if(session==null||now<=0)throw new IllegalStateException("Sessão nativa inválida.");
        byte[] wire=("{\"handle\":\""+session.handle+"\",\"expiresAtMs\":"+session.expiresAtMs+"}")
            .getBytes(StandardCharsets.US_ASCII);
        byte[] envelope=null;
        try {
            AxeNativeHttpsExchange.response(wire,now,now);
            envelope=java.nio.ByteBuffer.allocate(8+wire.length).putLong(now).put(wire).array();
            storeTrustedNativeOnly(context,envelope);
        } finally {
            Arrays.fill(wire,(byte)0);
            if(envelope!=null)Arrays.fill(envelope,(byte)0);
        }
    }

    static synchronized AxeNativeHttpsExchange.Session readExchangeSession(Context context,long now) throws Exception {
        byte[] envelope=null;
        byte[] wire=null;
        try {
            envelope=readTrustedNativeOnly(context);
            if(envelope.length<=8||envelope.length>8+AxeNativeHttpsExchange.MAX_BYTES)
                throw new IllegalStateException("Sessão nativa inválida.");
            java.nio.ByteBuffer buffer=java.nio.ByteBuffer.wrap(envelope);
            long storedAt=buffer.getLong();
            if(storedAt<=0||now<storedAt)throw new IllegalStateException("Sessão nativa inválida.");
            wire=new byte[buffer.remaining()];
            buffer.get(wire);
            AxeNativeHttpsExchange.Session session=AxeNativeHttpsExchange.response(wire,storedAt,storedAt);
            if(now>=session.expiresAtMs)throw new IllegalStateException("Sessão nativa expirada.");
            return session;
        } catch(Exception invalid) {
            clear(context);
            throw new IllegalStateException("Sessão nativa não pôde ser validada.");
        } finally {
            if(envelope!=null)Arrays.fill(envelope,(byte)0);
            if(wire!=null)Arrays.fill(wire,(byte)0);
        }
    }

    /** Future audited native caller only: exchange remains hard-disabled by
     * AxeNativeAuthPolicy, and no PluginMethod invokes this method.
     */
    static synchronized void exchangeAndStore(Context context,String code,String verifier,String nonce,String signature) throws Exception {
        AxeNativeHttpsExchange.Session session=AxeNativeHttpsExchange.exchange(code,verifier,nonce,signature);
        storeExchangeSession(context,session,System.currentTimeMillis());
    }

    /** Candidate native authorization path, without exposing raw credentials to the caller.
     * Synchronized with clear(), so a concurrent logout cannot be followed by a late vault write.
     * The compiled production gate is still enforced before signing or any network request.
     */
    static synchronized void exchangeGrantAndStore(Context context,AxeNativeAuthorizationAttempt.Grant grant,
        AxeNativeAuthorizationAttempt.Proof proof,AxeNativeAuthorizationAttempt.Signer signer)throws Exception{
        AxeNativeHttpsExchange.Session session=AxeNativeHttpsExchange.exchangeGrant(grant,proof,signer,
            System.currentTimeMillis(),android.os.SystemClock.elapsedRealtime());
        storeExchangeSession(context,session,System.currentTimeMillis());
    }

    /**
     * Returns plaintext bytes ONLY to trusted native code. Do not expose
     * this method or its return value from a Capacitor PluginMethod.
     */
    static synchronized byte[] readTrustedNativeOnly(Context context) throws Exception {
        try {
            SharedPreferences prefs = preferences(context);
            String ivEncoded = prefs.getString(IV_KEY, null);
            String encrypted = prefs.getString(CIPHER_KEY, null);
            if (ivEncoded == null || encrypted == null ||
                    ivEncoded.length() != 16 ||
                    encrypted.length() > 4 * ((MAX_MATERIAL_BYTES + TAG_BYTES + 2) / 3))
                throw new IllegalStateException("Sessão nativa ausente ou inválida.");
            byte[] iv = Base64.decode(ivEncoded, Base64.NO_WRAP);
            if (iv.length != IV_BYTES || !Base64.encodeToString(iv, Base64.NO_WRAP).equals(ivEncoded))
                throw new IllegalStateException("IV inválido.");
            byte[] ciphertext = Base64.decode(encrypted, Base64.NO_WRAP);
            if (ciphertext.length <= TAG_BYTES || ciphertext.length > MAX_MATERIAL_BYTES + TAG_BYTES ||
                    !Base64.encodeToString(ciphertext, Base64.NO_WRAP).equals(encrypted))
                throw new IllegalStateException("Credencial cifrada inválida.");
            try {
                Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
                cipher.init(Cipher.DECRYPT_MODE, key(false), new GCMParameterSpec(GCM_TAG_BITS, iv));
                cipher.updateAAD("com.axesistemas.axedespacho:session:v1".getBytes(StandardCharsets.US_ASCII));
                return cipher.doFinal(ciphertext);
            } finally {
                Arrays.fill(ciphertext, (byte) 0);
            }
        } catch (Exception invalid) {
            // Corrupt, incomplete or restored data must not be accepted.
            clear(context);
            throw new IllegalStateException("Sessão nativa não pôde ser validada.");
        }
    }

    /**
     * Status only means encrypted bytes exist; it is NOT proof of an active,
     * valid or authorized server session.
     */
    static boolean hasEncryptedData(Context context) {
        SharedPreferences prefs = preferences(context);
        return prefs.contains(IV_KEY) && prefs.contains(CIPHER_KEY);
    }

    static synchronized void clear(Context context) {
        boolean preferencesCleared = false;
        boolean keyCleared = false;
        // Attempt both independently. Do not report a successful logout if
        // either component cannot be confirmed removed.
        try { preferencesCleared = preferences(context).edit().clear().commit(); }
        catch (Exception ignored) { /* still attempt key deletion */ }
        try {
            KeyStore store = KeyStore.getInstance(KEYSTORE);
            store.load(null);
            if (store.containsAlias(KEY_ALIAS)) store.deleteEntry(KEY_ALIAS);
            keyCleared = !store.containsAlias(KEY_ALIAS);
        } catch (Exception ignored) { /* report generic failure below */ }
        if (!preferencesCleared || !keyCleared)
            throw new IllegalStateException("Não foi possível confirmar a limpeza da sessão nativa.");
    }
}
