package com.axesistemas.axedespacho;

import android.content.Context;
import android.content.pm.ApplicationInfo;
import android.os.SystemClock;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;

/** Dormant, native-only adapter. No registered transport, JS plugin or
 * operational authentication. A future isolated lab transport must validate
 * its server and consent before calling these methods. */
final class AxeNativeBoundSession {
    private AxeNativeBoundSession(){}
    interface Transport {
        AxeNativePkceAttempt.Registration registration();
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
    interface RevocationRecoveryTransport extends RevocationTransport {
        boolean confirmRevocation(String sessionHash,AxeNativeDeviceKey.Proof proof) throws Exception;
    }
    // A single native RAM receipt; deliberately NOT the bearer handle or an
    // authorization token. Never persist it or expose it to WebView/JS.
    private static final long RECEIPT_TTL_MS=60_000L;
    private static PendingRevocation pending;
    private static final class PendingRevocation {
        final Object generation;
        final String sessionHash;
        final AxeNativeDeviceKey.Proof proof;
        final long startedAt;
        PendingRevocation(String sessionHash,AxeNativeDeviceKey.Proof proof){
            this.generation=AxeNativeSessionVault.currentWriteGeneration();
            this.startedAt=SystemClock.elapsedRealtime();
            this.sessionHash=sessionHash;this.proof=proof;
        }
    }
    private static PendingRevocation currentReceipt(){
        long elapsed=SystemClock.elapsedRealtime();
        if(pending!=null&&(pending.generation!=AxeNativeSessionVault.currentWriteGeneration()||
            elapsed<pending.startedAt||elapsed-pending.startedAt>=RECEIPT_TTL_MS))pending=null;
        return pending;
    }
    private static void recordReceipt(byte[] current,AxeNativeDeviceKey.Proof proof) throws Exception {
        pending=new PendingRevocation(AxeNativeDeviceProof.sessionDigest(handle(current)),proof);
    }
    // Explicit retry only. The digest endpoint accepts just a destructive
    // signature tied to this exact family; never retransmits a credential.
    static synchronized boolean retryPendingLogout(Context context,RevocationRecoveryTransport transport) throws Exception {
        debugOnly(context);
        PendingRevocation receipt=currentReceipt();
        if(receipt==null)return false;
        if(!transport.confirmRevocation(receipt.sessionHash,receipt.proof))return false;
        // Transport can return after a separate native vault clear or
        // after the monotonic receipt deadline. A stale ACK is not a
        // confirmation for the current local generation.
        if(currentReceipt()!=receipt)return false;
        pending=null;
        return true;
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
        if(!(transport instanceof RevocationRecoveryTransport))
            throw new IllegalStateException("Transporte sem confirmação de revogação.");
        if(currentReceipt()!=null)throw new IllegalStateException("Confirmação de saída pendente.");
        Object generation=AxeNativeSessionVault.currentWriteGeneration();
        attempt.consumeForExchange(callback,elapsedNow,transport.registration(),(code,verifier)->{
            AxeNativeDeviceKey.Proof proof=AxeNativeDeviceKey.signPkceExchange(code,verifier,userId,orgId,teamId);
            if(!proof.deviceId.equals(approvedDevice))throw new IllegalStateException("Dispositivo divergente.");
            if(generation!=AxeNativeSessionVault.currentWriteGeneration())
                throw new IllegalStateException("Autorização local cancelada.");
            byte[] material=null;
            try{
                material=transport.exchange(code,verifier,proof);
                handle(material);
                try {
                    if(!AxeNativeSessionVault.storeIfGeneration(context,generation,material))
                        throw new IllegalStateException("Sessão local alterada durante a autorização.");
                } catch(Exception notStored) {
                    // Central has already issued a session. Close exactly that
                    // family without writing over a newer vault generation.
                    AxeNativeDeviceKey.Proof revoke=AxeNativeDeviceKey.signRevocation(handle(material),userId,orgId,teamId);
                    if(!approvedDevice.equals(revoke.deviceId))throw notStored;
                    recordReceipt(material,revoke);
                    // If unreachable, keep only the existing short-lived digest
                    // receipt for explicit recovery. Never retry the exchange.
                    retryPendingLogout(context,(RevocationRecoveryTransport)transport);
                    throw notStored;
                }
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
                boolean cleared=AxeNativeSessionVault.replaceIfCurrent(context,generation,current,null);
                if(transport instanceof RevocationTransport){
                    try{
                        AxeNativeDeviceKey.Proof revoke=AxeNativeDeviceKey.signRevocation(handle(current),userId,orgId,teamId);
                        if(revoke.deviceId.equals(approvedDevice)){
                            if(cleared&&transport instanceof RevocationRecoveryTransport)recordReceipt(current,revoke);
                            if(((RevocationTransport)transport).revoke(current,revoke))pending=null;
                        }
                    }catch(Exception unconfirmed){ /* local session discarded; digest receipt only */ }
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
            if(transport instanceof RevocationRecoveryTransport)recordReceipt(current,proof);
            boolean confirmed=transport.revoke(current,proof);
            if(confirmed)pending=null;
            return confirmed;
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
            if(generation!=AxeNativeSessionVault.currentWriteGeneration())return false;
            AxeNativeDeviceKey.Proof proof=AxeNativeDeviceKey.signSessionProbe(credential,nonce,userId,orgId,teamId);
            if(!proof.deviceId.equals(approvedDevice))throw new IllegalStateException("Dispositivo divergente.");
            if(generation!=AxeNativeSessionVault.currentWriteGeneration())return false;
            boolean authorized=transport.probe(material,nonce,proof);
            // A successful response is only relevant to the session that started it.
            return authorized && generation==AxeNativeSessionVault.currentWriteGeneration();
        }finally{Arrays.fill(material,(byte)0);}
    }
}
