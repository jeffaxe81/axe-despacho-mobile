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
    private static final int MAX_CIPHER_BYTES = MAX_MATERIAL_BYTES + GCM_TAG_BITS / 8;
    private static final int MAX_CIPHER_BASE64 = ((MAX_CIPHER_BYTES + 2) / 3) * 4;

    // An identity token (not a counter) prevents a delayed PKCE exchange
    // from persisting after a clear, even if the vault was empty at logout.
    private static Object writeGeneration=new Object();
    private AxeNativeSessionVault() {}

    static synchronized Object currentWriteGeneration(){return writeGeneration;}
    static synchronized boolean storeIfGeneration(Context context,Object expected,byte[] material) throws Exception {
        if(expected!=writeGeneration)return false;
        storeTrustedNativeOnly(context,material);
        return true;
    }

    private static SharedPreferences preferences(Context context) {
        return context.getApplicationContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    private static SecretKey key(boolean create, String alias) throws Exception {
        KeyStore store = KeyStore.getInstance(KEYSTORE);
        store.load(null);
        KeyStore.Entry existing = store.getEntry(alias, null);
        if (existing instanceof KeyStore.SecretKeyEntry) {
            return ((KeyStore.SecretKeyEntry) existing).getSecretKey();
        }
        if (!create) throw new IllegalStateException("Chave do dispositivo não encontrada.");
        KeyGenerator generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, KEYSTORE);
        generator.init(new KeyGenParameterSpec.Builder(
                alias, KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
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
        writeGeneration=new Object();
        storeMaterial(preferences(context),KEY_ALIAS,material);
    }

    private static void storeMaterial(SharedPreferences prefs,String alias,byte[] material) throws Exception {
        if (material == null || material.length == 0 || material.length > MAX_MATERIAL_BYTES)
            throw new IllegalArgumentException("Credencial nativa inválida.");
        byte[] copy = Arrays.copyOf(material, material.length);
        try {
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            // AndroidKeyStore randomized encryption requires a provider-generated IV.
            // Supplying a caller-generated IV with the default key policy fails.
            cipher.init(Cipher.ENCRYPT_MODE, key(true,alias));
            byte[] iv = cipher.getIV();
            if (iv == null || iv.length != IV_BYTES)
                throw new IllegalStateException("IV nativo inválido.");
            // AAD binds ciphertext to this app and to the vault protocol version.
            cipher.updateAAD("com.axesistemas.axedespacho:session:v1".getBytes(StandardCharsets.US_ASCII));
            byte[] encrypted = cipher.doFinal(copy);
            boolean persisted = prefs.edit()
                .putString(IV_KEY, Base64.encodeToString(iv, Base64.NO_WRAP))
                .putString(CIPHER_KEY, Base64.encodeToString(encrypted, Base64.NO_WRAP))
                .commit();
            Arrays.fill(encrypted, (byte) 0);
            if (!persisted) throw new IllegalStateException("Falha ao salvar sessão nativa.");
        } finally {
            Arrays.fill(copy, (byte) 0);
        }
    }

    /**
     * Returns plaintext bytes ONLY to trusted native code. Do not expose
     * this method or its return value from a Capacitor PluginMethod.
     */
    static synchronized byte[] readTrustedNativeOnly(Context context) throws Exception {
        return readMaterial(preferences(context),KEY_ALIAS);
    }
    static synchronized byte[] readIfGeneration(Context context,Object expected) throws Exception {
        if(expected!=writeGeneration)throw new IllegalStateException("Sessão nativa alterada.");
        return readTrustedNativeOnly(context);
    }

    /** Compare under the vault lock: a delayed response cannot restore a
     * session cleared or replaced while the request was in flight.
     * A null replacement discards only the matching old material. */
    static synchronized boolean replaceIfCurrent(Context context,Object generation,byte[] expected,byte[] replacement) throws Exception {
        return replaceMaterialIfGeneration(preferences(context),KEY_ALIAS,generation,expected,replacement);
    }
    private static synchronized boolean replaceMaterialIfGeneration(SharedPreferences prefs,String alias,Object generation,byte[] expected,byte[] replacement) throws Exception {
        if(generation!=writeGeneration)return false;
        boolean changed=replaceMaterialIfCurrent(prefs,alias,expected,replacement);
        if(changed)writeGeneration=new Object();
        return changed;
    }
    private static boolean replaceMaterialIfCurrent(SharedPreferences prefs,String alias,byte[] expected,byte[] replacement) throws Exception {
        if(!prefs.contains(IV_KEY)&&!prefs.contains(CIPHER_KEY))return false;
        byte[] current=readMaterial(prefs,alias);
        try {
            if(!java.security.MessageDigest.isEqual(expected,current))return false;
            if(replacement==null)clearMaterial(prefs,alias);
            else {
                try {storeMaterial(prefs,alias,replacement);}
                catch(Exception failed){clearMaterial(prefs,alias);throw failed;}
            }
            return true;
        } finally {Arrays.fill(current,(byte)0);}
    }

    private static byte[] readMaterial(SharedPreferences prefs,String alias) throws Exception {
        if (!prefs.contains(IV_KEY) && !prefs.contains(CIPHER_KEY))
            throw new IllegalStateException("Nenhuma sessão nativa.");
        try {
            String ivEncoded = prefs.getString(IV_KEY, null);
            String encrypted = prefs.getString(CIPHER_KEY, null);
            // Partial writes, incompatible preference types and oversized data
            // must fail closed before decoding or attempting decryption.
            if (ivEncoded == null || encrypted == null ||
                ivEncoded.length() != 16 || encrypted.length() > MAX_CIPHER_BASE64)
                throw new IllegalStateException("Sessão nativa inválida.");
            byte[] iv = Base64.decode(ivEncoded, Base64.NO_WRAP);
            if (iv.length != IV_BYTES) throw new IllegalStateException("IV inválido.");
            byte[] ciphertext = Base64.decode(encrypted, Base64.NO_WRAP);
            if (ciphertext.length <= GCM_TAG_BITS / 8 || ciphertext.length > MAX_CIPHER_BYTES)
                throw new IllegalStateException("Sessão nativa inválida.");
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.DECRYPT_MODE, key(false,alias), new GCMParameterSpec(GCM_TAG_BITS, iv));
            cipher.updateAAD("com.axesistemas.axedespacho:session:v1".getBytes(StandardCharsets.US_ASCII));
            return cipher.doFinal(ciphertext);
        } catch (Exception invalid) {
            // If the key was invalidated or backup restored an unpaired
            // ciphertext, fail closed and destroy the unusable data.
            try { clearMaterial(prefs,alias); } catch (Exception ignored) {}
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
        writeGeneration=new Object();
        clearMaterial(preferences(context),KEY_ALIAS);
    }

    private static void clearMaterial(SharedPreferences prefs,String alias) {
        boolean erased = prefs.edit().clear().commit();
        boolean keyErased = false;
        try {
            KeyStore store = KeyStore.getInstance(KEYSTORE);
            store.load(null);
            if (store.containsAlias(alias)) store.deleteEntry(alias);
            keyErased = !store.containsAlias(alias);
        } catch (Exception ignored) {
            // Both deletion outcomes must be confirmed before reporting success.
        }
        if (!erased || !keyErased)
            throw new IllegalStateException("Limpeza da sessão nativa não confirmada.");
    }
    /** Same AES-GCM implementation, disposable preferences and key alias.
     * Tests fresh ciphertext, round trip, tamper rejection and confirmed wipe. */
    static boolean runDebugSelfTest(Context context) {
        if((context.getApplicationInfo().flags&android.content.pm.ApplicationInfo.FLAG_DEBUGGABLE)==0)return false;
        String alias="axe_session_lab_"+java.util.UUID.randomUUID();
        SharedPreferences prefs=context.getApplicationContext().getSharedPreferences(alias,Context.MODE_PRIVATE);
        byte[] synthetic="AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA".getBytes(StandardCharsets.US_ASCII);
        byte[] restored=null;
        boolean passed=false;
        try {
            storeMaterial(prefs,alias,synthetic);
            String initialIv=prefs.getString(IV_KEY,"");
            restored=readMaterial(prefs,alias);
            boolean matches=Arrays.equals(synthetic,restored);
            storeMaterial(prefs,alias,synthetic);
            boolean fresh=!initialIv.equals(prefs.getString(IV_KEY,""));
            byte[] corrupted=Base64.decode(prefs.getString(CIPHER_KEY,""),Base64.NO_WRAP);
            corrupted[0]^=1;
            prefs.edit().putString(CIPHER_KEY,Base64.encodeToString(corrupted,Base64.NO_WRAP)).commit();
            Arrays.fill(corrupted,(byte)0);
            boolean rejected=false;
            try {byte[] unexpected=readMaterial(prefs,alias);Arrays.fill(unexpected,(byte)0);}
            catch(Exception expected){rejected=true;}
            boolean tamperWiped=rejected&&!prefs.contains(CIPHER_KEY)&&!prefs.contains(IV_KEY);
            storeMaterial(prefs,alias,synthetic);
            prefs.edit().remove(CIPHER_KEY).commit();
            boolean partialRejected=false;
            try {byte[] unexpected=readMaterial(prefs,alias);Arrays.fill(unexpected,(byte)0);}
            catch(Exception expected){partialRejected=true;}
            KeyStore check=KeyStore.getInstance(KEYSTORE);check.load(null);
            boolean partialWiped=partialRejected&&!prefs.contains(IV_KEY)&&!check.containsAlias(alias);
            storeMaterial(prefs,alias,synthetic);
            prefs.edit().putString(CIPHER_KEY,new String(new char[MAX_CIPHER_BASE64+1]).replace('\0','A')).commit();
            boolean oversizedRejected=false;
            try {byte[] unexpected=readMaterial(prefs,alias);Arrays.fill(unexpected,(byte)0);}
            catch(Exception expected){oversizedRejected=true;}
            boolean oversizedWiped=oversizedRejected&&!prefs.contains(CIPHER_KEY);
            byte[] successor="QQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQ".getBytes(StandardCharsets.US_ASCII);
            storeMaterial(prefs,alias,synthetic);
            boolean staleGenerationRejected=!replaceMaterialIfGeneration(prefs,alias,new Object(),synthetic,null);
            byte[] stillCurrent=readMaterial(prefs,alias);
            boolean staleGenerationPreserved=Arrays.equals(synthetic,stillCurrent);
            Arrays.fill(stillCurrent,(byte)0);
            boolean replaced=replaceMaterialIfCurrent(prefs,alias,synthetic,successor);
            boolean staleRejected=!replaceMaterialIfCurrent(prefs,alias,synthetic,null);
            byte[] latest=readMaterial(prefs,alias);
            boolean successorPreserved=Arrays.equals(successor,latest);
            Arrays.fill(latest,(byte)0);
            boolean loggedOut=replaceMaterialIfCurrent(prefs,alias,successor,null);
            boolean noRestore=!replaceMaterialIfCurrent(prefs,alias,successor,synthetic);
            Arrays.fill(successor,(byte)0);
            passed=matches&&fresh&&tamperWiped&&partialWiped&&oversizedWiped&&
                staleGenerationRejected&&staleGenerationPreserved&&replaced&&staleRejected&&successorPreserved&&loggedOut&&noRestore&&!prefs.contains(CIPHER_KEY);
        }catch(Exception ignored){passed=false;}
        finally{
            Arrays.fill(synthetic,(byte)0);
            if(restored!=null)Arrays.fill(restored,(byte)0);
            try{clearMaterial(prefs,alias);context.getApplicationContext().deleteSharedPreferences(alias);}
            catch(Exception ignored){passed=false;}
        }
        return passed;
    }
}
