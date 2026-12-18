package com.axesistemas.axedespacho;

import android.content.Context;
import android.content.pm.ApplicationInfo;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Log;

import java.security.KeyPairGenerator;
import java.security.KeyStore;
import java.security.Signature;
import java.security.spec.ECGenParameterSpec;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicBoolean;

/**
 * Package-private native device identity. No JS bridge, network, token store
 * or public enrollment endpoint. The Central must approve the SPKI fingerprint
 * before a proof can be accepted. No claim of hardware-backed attestation.
 */
final class AxeNativeDeviceKey {
    private static final String PROVIDER="AndroidKeyStore";
    private static final String ALIAS="axe_despacho_device_signing_v1";
    private static final AtomicBoolean LAB_STARTED=new AtomicBoolean();
    private AxeNativeDeviceKey() {}

    static final class Proof {
        final String deviceId,publicKeySpki,signature;
        Proof(String deviceId,String publicKeySpki,String signature) {
            this.deviceId=deviceId;this.publicKeySpki=publicKeySpki;this.signature=signature;
        }
    }
    private static KeyStore store() throws Exception {
        KeyStore ks=KeyStore.getInstance(PROVIDER);ks.load(null);return ks;
    }
    private static KeyStore.PrivateKeyEntry read(String alias) throws Exception {
        KeyStore.Entry entry=store().getEntry(alias,null);
        if(!(entry instanceof KeyStore.PrivateKeyEntry))
            throw new IllegalStateException("Chave de dispositivo não cadastrada.");
        KeyStore.PrivateKeyEntry key=(KeyStore.PrivateKeyEntry)entry;
        if(!"EC".equals(key.getPrivateKey().getAlgorithm())||key.getPrivateKey().getEncoded()!=null)
            throw new IllegalStateException("Chave de dispositivo inválida.");
        return key;
    }
    private static void create(String alias) throws Exception {
        KeyPairGenerator generator=KeyPairGenerator.getInstance(KeyProperties.KEY_ALGORITHM_EC,PROVIDER);
        generator.initialize(new KeyGenParameterSpec.Builder(alias,KeyProperties.PURPOSE_SIGN)
            .setAlgorithmParameterSpec(new ECGenParameterSpec("secp256r1"))
            .setDigests(KeyProperties.DIGEST_SHA256)
            .build());
        generator.generateKeyPair();
    }
    /** Future privileged enrollment ONLY. Never invoked on login, from JS or
     * after an invalid/missing key during a sign operation. No private bytes. */
    static synchronized String prepareEnrollmentFingerprint() throws Exception {
        if(!store().containsAlias(ALIAS))create(ALIAS);
        return AxeNativeDeviceProof.fingerprint(read(ALIAS).getCertificate().getPublicKey().getEncoded());
    }
    static synchronized String prepareEnrollmentPublicKey() throws Exception {
        prepareEnrollmentFingerprint();
        return readEnrollmentPublicKey();
    }
    static synchronized String readEnrollmentPublicKey() throws Exception {
        return AxeNativeDeviceProof.b64(read(ALIAS).getCertificate().getPublicKey().getEncoded());
    }
    private static Proof signChallenge(String alias,String operation,String credential,long userId,
                                      long organizationId,long teamId,String nonce) throws Exception {
        KeyStore.PrivateKeyEntry key=read(alias);
        byte[] spki=key.getCertificate().getPublicKey().getEncoded();
        String deviceId=AxeNativeDeviceProof.fingerprint(spki);
        Signature signer=Signature.getInstance("SHA256withECDSA");
        signer.initSign(key.getPrivateKey());
        signer.update(AxeNativeDeviceProof.challengeMessage(operation,credential,deviceId,userId,organizationId,teamId,nonce));
        return new Proof(deviceId,AxeNativeDeviceProof.b64(spki),AxeNativeDeviceProof.b64(signer.sign()));
    }
    static synchronized Proof signEnrollmentChallenge(String nonce,long userId,long organizationId,long teamId) throws Exception {
        return signChallenge(ALIAS,"enrollment-confirm",nonce,userId,organizationId,teamId,nonce);
    }
    static synchronized Proof signSessionProbe(String handle,String nonce,long userId,long organizationId,long teamId) throws Exception {
        return signChallenge(ALIAS,"session-probe",handle,userId,organizationId,teamId,nonce);
    }
    private static Proof sign(String alias,String operation,String credential,long userId,
                              long organizationId,long teamId,String challenge) throws Exception {
        KeyStore.PrivateKeyEntry key=read(alias);
        byte[] spki=key.getCertificate().getPublicKey().getEncoded();
        String deviceId=AxeNativeDeviceProof.fingerprint(spki);
        Signature signer=Signature.getInstance("SHA256withECDSA");
        signer.initSign(key.getPrivateKey());
        signer.update(AxeNativeDeviceProof.message(operation,credential,deviceId,userId,organizationId,teamId,challenge));
        return new Proof(deviceId,AxeNativeDeviceProof.b64(spki),AxeNativeDeviceProof.b64(signer.sign()));
    }
    // Trusted future native code only, after callback/consent. Missing key fails closed.
    static synchronized Proof signPkceExchange(String code,byte[] verifier,long userId,long organizationId,long teamId) throws Exception {
        return sign(ALIAS,"pkce-exchange",code,userId,organizationId,teamId,AxeNativeDeviceProof.challenge(verifier));
    }
    static synchronized Proof signRotation(String handle,long userId,long organizationId,long teamId) throws Exception {
        return sign(ALIAS,"session-rotate",handle,userId,organizationId,teamId,"-");
    }
    static synchronized Proof signRevocation(String handle,long userId,long organizationId,long teamId) throws Exception {
        return sign(ALIAS,"session-revoke",handle,userId,organizationId,teamId,"-");
    }

    /** On a debug build only, use a disposable alias and synthetic values.
     * No enrolled key, credential, signature or fingerprint is logged. */
    static void runDebugSelfTest(Context context) {
        if((context.getApplicationInfo().flags&ApplicationInfo.FLAG_DEBUGGABLE)==0||
           !LAB_STARTED.compareAndSet(false,true))return;
        new Thread(()->{
            String alias="axe_despacho_device_proof_lab_"+UUID.randomUUID();
            boolean passed=false;
            try {
                create(alias);
                String code="AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA",challenge="BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB";
                Proof proof=sign(alias,"pkce-exchange",code,31,44,55,challenge);
                KeyStore.PrivateKeyEntry key=read(alias);
                byte[] signature=java.util.Base64.getUrlDecoder().decode(proof.signature);
                Signature verifier=Signature.getInstance("SHA256withECDSA");
                verifier.initVerify(key.getCertificate().getPublicKey());
                verifier.update(AxeNativeDeviceProof.message("pkce-exchange",code,proof.deviceId,31,44,55,challenge));
                boolean valid=verifier.verify(signature);
                verifier.initVerify(key.getCertificate().getPublicKey());
                verifier.update(AxeNativeDeviceProof.message("pkce-exchange",code,proof.deviceId,31,44,56,challenge));
                boolean scopeRejected=!verifier.verify(signature);
                String nonce="QQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQ";
                Proof request=signChallenge(alias,"session-probe",code,31,44,55,nonce);
                byte[] requestSig=java.util.Base64.getUrlDecoder().decode(request.signature);
                verifier.initVerify(key.getCertificate().getPublicKey());
                verifier.update(AxeNativeDeviceProof.challengeMessage("session-probe",code,request.deviceId,31,44,55,nonce));
                boolean requestValid=verifier.verify(requestSig);
                verifier.initVerify(key.getCertificate().getPublicKey());
                verifier.update(AxeNativeDeviceProof.challengeMessage("session-probe",code,request.deviceId,31,44,55,code));
                boolean nonceRejected=!verifier.verify(requestSig);
                Proof rotation=sign(alias,"session-rotate",code,31,44,55,"-");
                byte[] rotationSig=java.util.Base64.getUrlDecoder().decode(rotation.signature);
                verifier.initVerify(key.getCertificate().getPublicKey());
                verifier.update(AxeNativeDeviceProof.message("session-rotate",code,rotation.deviceId,31,44,55,"-"));
                boolean rotationValid=verifier.verify(rotationSig);
                verifier.initVerify(key.getCertificate().getPublicKey());
                verifier.update(AxeNativeDeviceProof.message("session-rotate",nonce,rotation.deviceId,31,44,55,"-"));
                boolean substitutedHandleRejected=!verifier.verify(rotationSig);
                passed=valid&&scopeRejected&&requestValid&&nonceRejected&&rotationValid&&substitutedHandleRejected&&AxeNativeSessionVault.runDebugSelfTest(context)&&AxeNativeLabTransport.runDebugSelfTest(context);
            } catch(Exception ignored) {passed=false;}
            finally {
                try {store().deleteEntry(alias);if(store().containsAlias(alias))passed=false;}
                catch(Exception ignored) {passed=false;}
            }
            Log.i("AxeDeviceProofLab",passed?"AXE_DEVICE_PROOF_SELFTEST_PASS":"AXE_DEVICE_PROOF_SELFTEST_FAIL");
        },"axe-device-proof-lab").start();
    }
}
