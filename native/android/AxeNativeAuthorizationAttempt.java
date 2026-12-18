package com.axesistemas.axedespacho;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.util.Arrays;
import java.util.Base64;

/** Native-only, one-shot PKCE/callback/proof composition. No endpoint or login is enabled. */
final class AxeNativeAuthorizationAttempt {
    private static final int ENTROPY_BYTES = 32;
    private static final long LAB_TTL_MS = 5 * 60 * 1000L;
    private final long issued, elapsedStart, expires, elapsedDeadline;
    private final AxeNativeCallbackGuard.PendingAttempt pending;
    final String challenge, state;
    private byte[] pendingVerifier;

    private static byte[] random() {
        byte[] random = new byte[ENTROPY_BYTES];
        new SecureRandom().nextBytes(random);
        try { return Base64.getUrlEncoder().withoutPadding().encode(random); }
        finally { Arrays.fill(random, (byte) 0); }
    }
    private static byte[] digest(byte[] value) {
        try { return MessageDigest.getInstance("SHA-256").digest(value); }
        catch (Exception failure) { throw new IllegalStateException("PKCE indisponível."); }
    }
    private static String hashAuthorizationCode(String code) {
        byte[] hash=digest(code.getBytes(StandardCharsets.US_ASCII));
        StringBuilder result=new StringBuilder(64);
        for(byte b:hash) { result.append(Character.forDigit((b >>> 4)&15,16)); result.append(Character.forDigit(b&15,16)); }
        return result.toString();
    }
    private static IllegalArgumentException denied() {
        return new IllegalArgumentException("Tentativa de autorização nativa inválida ou consumida.");
    }
    AxeNativeAuthorizationAttempt(long now,long elapsed) {
        if(now<=0||elapsed<0||now>Long.MAX_VALUE-LAB_TTL_MS||elapsed>Long.MAX_VALUE-LAB_TTL_MS)throw denied();
        issued=now; elapsedStart=elapsed; expires=now+LAB_TTL_MS; elapsedDeadline=elapsed+LAB_TTL_MS;
        pendingVerifier=random();
        challenge=Base64.getUrlEncoder().withoutPadding().encodeToString(digest(pendingVerifier));
        byte[] randomState=random();
        try { state=new String(randomState,StandardCharsets.US_ASCII); }
        finally { Arrays.fill(randomState,(byte)0); }
        pending=new AxeNativeCallbackGuard.PendingAttempt(state,issued,expires);
    }
    long expiresAtMs(){return expires;}
    private boolean validClock(long now,long elapsed){
        return now>=issued&&now<expires&&elapsed>=elapsedStart&&elapsed<elapsedDeadline;
    }
    synchronized boolean isPending(long now,long elapsed){
        if(!validClock(now,elapsed))clear();
        return pendingVerifier!=null;
    }
    synchronized void clear(){
        if(pendingVerifier!=null)Arrays.fill(pendingVerifier, (byte) 0);
        pendingVerifier=null;
    }
    synchronized Grant consume(String callback,String redirect,String issuer,long now,long elapsed){
        if(!isPending(now,elapsed))throw denied();
        try{
            String code=AxeNativeCallbackGuard.validateAndConsume(callback,redirect,issuer,pending,now);
            return new Grant(this,code,redirect,issuer,pendingVerifier.clone());
        }finally{clear();}
    }
    interface Signer { String sign(Proof proof) throws Exception; }
    static final class Proof {
        final String nonce,deviceHash,codeHash;
        final long user,organization,team,issued,expires;
        Proof(String nonce,String deviceHash,long user,long organization,long team,String codeHash,long issued,long expires){
            this.nonce=nonce;this.deviceHash=deviceHash;this.user=user;this.organization=organization;this.team=team;
            this.codeHash=codeHash;this.issued=issued;this.expires=expires;
        }
        byte[] message(){return AxeDeviceProofMessage.encode(nonce,deviceHash,user,organization,team,codeHash,issued,expires);}
    }
    static final class Grant {
        private final AxeNativeAuthorizationAttempt origin;
        private final String redirect,issuer;
        private String code;
        private byte[] verifier;
        private Grant(AxeNativeAuthorizationAttempt origin,String code,String redirect,String issuer,byte[] verifier){
            this.origin=origin;this.code=code;this.redirect=redirect;this.issuer=issuer;this.verifier=verifier;
        }
        synchronized boolean matchesConfiguration(String expectedRedirect,String expectedIssuer){
            return verifier!=null&&redirect.equals(expectedRedirect)&&issuer.equals(expectedIssuer);
        }
        synchronized String codeHash(){if(code==null)throw denied();return hashAuthorizationCode(code);}
        synchronized void clear(){
            if(verifier!=null)Arrays.fill(verifier,(byte)0);
            verifier=null;code=null;
        }
        synchronized byte[] exchangeBody(Proof proof,Signer signer,String client,long now,long elapsed)throws Exception{
            if(verifier==null)throw denied();
            byte[] local=verifier;
            String localCode=code;
            // Invalidate before external signer is called, even on reentrant or failed signing.
            verifier=null;code=null;
            try{
                if(!origin.validClock(now,elapsed)||proof==null||signer==null||
                    proof.issued<origin.issued||now<proof.issued||now>=proof.expires||
                    !hashAuthorizationCode(localCode).equals(proof.codeHash))throw denied();
                proof.message(); // Enforce exact canonical proof shape and lifetime.
                String signature=signer.sign(proof);
                return AxeNativeHttpsExchange.request(localCode,new String(local,StandardCharsets.US_ASCII),
                    client,redirect,proof.nonce,signature,issuer);
            }finally{Arrays.fill(local,(byte)0);}
        }
    }
}
