package com.axesistemas.axedespacho;

import android.content.Context;
import android.content.pm.ApplicationInfo;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;

/** Dormant, native-only adapter. No registered transport, JS plugin or
 * operational authentication. A future isolated lab transport must validate
 * its server and consent before calling these methods. */
final class AxeNativeBoundSession {
    private AxeNativeBoundSession(){}
    interface Transport {
        byte[] exchange(String code,byte[] verifier,AxeNativeDeviceKey.Proof proof) throws Exception;
        String challenge(byte[] handle,String publicKeySpki) throws Exception;
        boolean probe(byte[] handle,String nonce,AxeNativeDeviceKey.Proof proof) throws Exception;
    }
    private static void debugOnly(Context context){
        if((context.getApplicationInfo().flags&ApplicationInfo.FLAG_DEBUGGABLE)==0)
            throw new IllegalStateException("Autenticação nativa restrita ao laboratório.");
    }
    private static String handle(byte[] material){
        if(material==null||material.length!=43)throw new IllegalArgumentException("Sessão inválida.");
        String value=new String(material,StandardCharsets.US_ASCII);
        if(!value.matches("[A-Za-z0-9_-]{43}")||
           !AxeNativeDeviceProof.b64(java.util.Base64.getUrlDecoder().decode(value)).equals(value))
            throw new IllegalArgumentException("Sessão inválida.");
        return value;
    }
    static synchronized void complete(Context context,AxeNativePkceAttempt attempt,String callback,long elapsedNow,
        String approvedDevice,long userId,long orgId,long teamId,Transport transport){
        debugOnly(context);
        attempt.consumeForExchange(callback,elapsedNow,(code,verifier)->{
            AxeNativeDeviceKey.Proof proof=AxeNativeDeviceKey.signPkceExchange(code,verifier,userId,orgId,teamId);
            if(!proof.deviceId.equals(approvedDevice))throw new IllegalStateException("Dispositivo divergente.");
            byte[] material=null;
            try{
                material=transport.exchange(code,verifier,proof);
                handle(material);
                AxeNativeSessionVault.storeTrustedNativeOnly(context,material);
            }finally{if(material!=null)Arrays.fill(material,(byte)0);}
        });
    }
    /** Every retry must ask for a fresh challenge. Never keep proof or nonce
     * after the call or grant operational access based on this diagnostic. */
    static synchronized boolean probe(Context context,String approvedDevice,long userId,long orgId,long teamId,
        Transport transport) throws Exception {
        debugOnly(context);
        byte[] material=AxeNativeSessionVault.readTrustedNativeOnly(context);
        try{
            String credential=handle(material);
            String spki=AxeNativeDeviceKey.readEnrollmentPublicKey();
            String fingerprint=AxeNativeDeviceProof.fingerprint(java.util.Base64.getUrlDecoder().decode(spki));
            if(!approvedDevice.equals(fingerprint))throw new IllegalStateException("Dispositivo divergente.");
            String nonce=transport.challenge(material,spki);
            AxeNativeDeviceKey.Proof proof=AxeNativeDeviceKey.signSessionProbe(credential,nonce,userId,orgId,teamId);
            if(!proof.deviceId.equals(approvedDevice))throw new IllegalStateException("Dispositivo divergente.");
            return transport.probe(material,nonce,proof);
        }finally{Arrays.fill(material,(byte)0);}
    }
}
