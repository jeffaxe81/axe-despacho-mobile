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
    interface RotationTransport {
        byte[] rotate(byte[] handle,AxeNativeDeviceKey.Proof proof) throws Exception;
    }
    interface RevocationTransport {
        boolean revoke(byte[] handle,AxeNativeDeviceKey.Proof proof) throws Exception;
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
        Object generation=AxeNativeSessionVault.currentWriteGeneration();
        attempt.consumeForExchange(callback,elapsedNow,(code,verifier)->{
            AxeNativeDeviceKey.Proof proof=AxeNativeDeviceKey.signPkceExchange(code,verifier,userId,orgId,teamId);
            if(!proof.deviceId.equals(approvedDevice))throw new IllegalStateException("Dispositivo divergente.");
            byte[] material=null;
            try{
                material=transport.exchange(code,verifier,proof);
                handle(material);
                if(!AxeNativeSessionVault.storeIfGeneration(context,generation,material))
                    throw new IllegalStateException("Sessão local alterada durante a autorização.");
            }finally{if(material!=null)Arrays.fill(material,(byte)0);}
        });
    }
    /** Native-only, one-attempt rotation. A lost response may mean that the
     * server already retired the old handle. Never replay or restore it. */
    static synchronized void rotate(Context context,String approvedDevice,long userId,long orgId,long teamId,
        RotationTransport transport) throws Exception {
        debugOnly(context);
        Object generation=AxeNativeSessionVault.currentWriteGeneration();
        byte[] current=AxeNativeSessionVault.readIfGeneration(context,generation);
        byte[] outbound=null,replacement=null;
        boolean dispatched=false;
        try {
            String credential=handle(current);
            AxeNativeDeviceKey.Proof proof=AxeNativeDeviceKey.signRotation(credential,userId,orgId,teamId);
            if(!proof.deviceId.equals(approvedDevice))throw new IllegalStateException("Dispositivo divergente.");
            outbound=Arrays.copyOf(current,current.length);
            if(generation!=AxeNativeSessionVault.currentWriteGeneration())
                throw new IllegalStateException("Sessão local alterada antes da rotação.");
            dispatched=true;
            replacement=transport.rotate(outbound,proof);
            handle(replacement);
            if(java.security.MessageDigest.isEqual(current,replacement))
                throw new IllegalStateException("Rotação sem substituição.");
            if(!AxeNativeSessionVault.replaceIfCurrent(context,generation,current,replacement))
                throw new IllegalStateException("Sessão local alterada durante a rotação.");
        } catch(Exception failed) {
            if(dispatched){
                // A lost rotation ACK can leave an unknown successor live.
                // Use the retired handle to close its family, never restore it.
                // A disconnected device cannot promise remote revocation.
                AxeNativeSessionVault.replaceIfCurrent(context,generation,current,null);
                if(transport instanceof RevocationTransport){
                    try{
                        AxeNativeDeviceKey.Proof revoke=AxeNativeDeviceKey.signRevocation(handle(current),userId,orgId,teamId);
                        if(revoke.deviceId.equals(approvedDevice))
                            ((RevocationTransport)transport).revoke(current,revoke);
                    }catch(Exception unconfirmed){ /* local session still discarded */ }
                }
            }
            throw new IllegalStateException("Rotação não confirmada. Nova autorização necessária.");
        } finally {
            Arrays.fill(current,(byte)0);
            if(outbound!=null)Arrays.fill(outbound,(byte)0);
            if(replacement!=null)Arrays.fill(replacement,(byte)0);
        }
    }
    /** Local logout is fail-closed even on an ambiguous network outcome.
     * A true result is an explicit server acknowledgement, not merely a
     * local wipe. Never persist the handle for a background retry. */
    static synchronized boolean logout(Context context,String approvedDevice,long userId,long orgId,long teamId,
        RevocationTransport transport) throws Exception {
        debugOnly(context);
        Object generation=AxeNativeSessionVault.currentWriteGeneration();
        byte[] current=AxeNativeSessionVault.readIfGeneration(context,generation);
        try {
            AxeNativeDeviceKey.Proof proof=AxeNativeDeviceKey.signRevocation(handle(current),userId,orgId,teamId);
            if(!proof.deviceId.equals(approvedDevice))throw new IllegalStateException("Dispositivo divergente.");
            if(!AxeNativeSessionVault.replaceIfCurrent(context,generation,current,null))
                throw new IllegalStateException("Sessão local alterada durante o logout.");
            return transport.revoke(current,proof);
        }finally{
            try{AxeNativeSessionVault.replaceIfCurrent(context,generation,current,null);}
            finally{Arrays.fill(current,(byte)0);}
        }
    }
    /** Every retry must ask for a fresh challenge. Never keep proof or nonce
     * after the call or grant operational access based on this diagnostic. */
    static synchronized boolean probe(Context context,String approvedDevice,long userId,long orgId,long teamId,
        Transport transport) throws Exception {
        debugOnly(context);
        Object generation=AxeNativeSessionVault.currentWriteGeneration();
        byte[] material=AxeNativeSessionVault.readIfGeneration(context,generation);
        try{
            String credential=handle(material);
            String spki=AxeNativeDeviceKey.readEnrollmentPublicKey();
            String fingerprint=AxeNativeDeviceProof.fingerprint(java.util.Base64.getUrlDecoder().decode(spki));
            if(!approvedDevice.equals(fingerprint))throw new IllegalStateException("Dispositivo divergente.");
            String nonce=transport.challenge(material,spki);
            AxeNativeDeviceKey.Proof proof=AxeNativeDeviceKey.signSessionProbe(credential,nonce,userId,orgId,teamId);
            if(!proof.deviceId.equals(approvedDevice))throw new IllegalStateException("Dispositivo divergente.");
            boolean authorized=transport.probe(material,nonce,proof);
            // A successful response is only relevant to the session that started it.
            return authorized && generation==AxeNativeSessionVault.currentWriteGeneration();
        }finally{Arrays.fill(material,(byte)0);}
    }
}
