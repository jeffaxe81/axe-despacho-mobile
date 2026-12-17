package com.axesistemas.axedespacho;

import android.content.Context;
import android.content.pm.ApplicationInfo;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import java.security.KeyPairGenerator;
import java.security.KeyStore;
import java.security.PrivateKey;
import java.security.Signature;
import java.security.spec.ECGenParameterSpec;
import java.util.Base64;

/**
 * Dormant debug-only Keystore signing candidate. No plugin, endpoint,
 * arbitrary-message signing method or automatic key regeneration.
 * Never enroll the lab key in an operational registry.
 */
final class AxeDeviceProofSigner {
    private static final String ALIAS = "axe_despacho_device_proof_lab_v1";
    private static final String PROVIDER = "AndroidKeyStore";
    private AxeDeviceProofSigner() {}
    private static void requireDebug(Context context) {
        if (context == null || (context.getApplicationInfo().flags &
            ApplicationInfo.FLAG_DEBUGGABLE) == 0)
            throw new IllegalStateException("Assinatura de laboratório indisponível.");
    }
    private static KeyStore store() throws Exception {
        KeyStore ks = KeyStore.getInstance(PROVIDER);
        ks.load(null);
        return ks;
    }
    /** Explicit local provisioning; no silent replacement of existing keys. */
    static synchronized String provisionLabKey(Context context) throws Exception {
        requireDebug(context);
        KeyStore ks = store();
        if (ks.containsAlias(ALIAS)) throw new IllegalStateException("Chave de laboratório já existe.");
        KeyPairGenerator generator = KeyPairGenerator.getInstance(KeyProperties.KEY_ALGORITHM_EC, PROVIDER);
        generator.initialize(new KeyGenParameterSpec.Builder(ALIAS, KeyProperties.PURPOSE_SIGN)
            .setAlgorithmParameterSpec(new ECGenParameterSpec("secp256r1"))
            .setDigests(KeyProperties.DIGEST_SHA256)
            .build());
        return Base64.getUrlEncoder().withoutPadding()
            .encodeToString(generator.generateKeyPair().getPublic().getEncoded());
    }
    static synchronized String signLabChallenge(Context context, String nonce, String deviceHash,
        long user, long organization, long team, String codeHash, long issuedAt, long expiresAt,
        long now) throws Exception {
        requireDebug(context);
        byte[] message = AxeDeviceProofMessage.encode(nonce, deviceHash, user, organization,
            team, codeHash, issuedAt, expiresAt);
        if (now < issuedAt || now >= expiresAt)
            throw new IllegalArgumentException("Desafio de dispositivo expirado.");
        KeyStore.Entry entry = store().getEntry(ALIAS, null);
        if (!(entry instanceof KeyStore.PrivateKeyEntry))
            throw new IllegalStateException("Chave de laboratório indisponível.");
        PrivateKey key = ((KeyStore.PrivateKeyEntry) entry).getPrivateKey();
        Signature signer = Signature.getInstance("SHA256withECDSA");
        signer.initSign(key);
        signer.update(message);
        return Base64.getUrlEncoder().withoutPadding().encodeToString(signer.sign());
    }
    static synchronized void clearLabKey(Context context) throws Exception {
        requireDebug(context);
        KeyStore ks = store();
        if (ks.containsAlias(ALIAS)) ks.deleteEntry(ALIAS);
    }
}
