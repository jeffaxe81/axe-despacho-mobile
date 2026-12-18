package com.axesistemas.axedespacho;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.Base64;

final class AxeNativeAuthorizationAttemptHarness {
    private static final long NOW=1_800_000_000_000L;
    private static final String ISSUER="https://identity.axe.example";
    private static final String REDIRECT="https://app.axe.example/mobile/oauth/callback";
    private static final String CODE=Base64.getUrlEncoder().withoutPadding().encodeToString(new byte[32]);
    private static final String HASH="a".repeat(64);
    interface Action { void run() throws Exception; }
    private static void reject(Action action)throws Exception{
        try{action.run();}catch(IllegalArgumentException expected){return;}
        throw new AssertionError("Expected rejection");
    }
    private static void check(boolean value){if(!value)throw new AssertionError("Auth flow invariant");}
    private static String callback(String state){return REDIRECT+"?code="+CODE+"&state="+state+"&iss="+ISSUER;}
    private static AxeNativeAuthorizationAttempt.Grant grant(AxeNativeAuthorizationAttempt a){
        return a.consume(callback(a.state),REDIRECT,ISSUER,NOW+1,101);
    }
    private static AxeNativeAuthorizationAttempt.Proof proof(String hash,long issued){
        return new AxeNativeAuthorizationAttempt.Proof(CODE,HASH,31,44,55,hash,issued,issued+60_000);
    }
    public static void main(String[] args)throws Exception{
        AxeNativeAuthorizationAttempt a=new AxeNativeAuthorizationAttempt(NOW,100);
        AxeNativeAuthorizationAttempt another=new AxeNativeAuthorizationAttempt(NOW,100);
        check(!a.challenge.equals(another.challenge)&&!a.state.equals(another.state));
        var g=grant(a);
        reject(()->grant(a));
        var p=proof(g.codeHash(),NOW+1);
        byte[] body=g.exchangeBody(p,x->"AQ","axe-despacho-android",NOW+2,102);
        String wire=new String(body,StandardCharsets.US_ASCII);
        String verifier=wire.split("\"codeVerifier\":\"")[1].split("\"")[0];
        check(Base64.getUrlEncoder().withoutPadding().encodeToString(MessageDigest.getInstance("SHA-256")
            .digest(verifier.getBytes(StandardCharsets.US_ASCII))).equals(a.challenge));
        java.util.Arrays.fill(body,(byte)0);
        reject(()->g.exchangeBody(p,x->"AQ","axe-despacho-android",NOW+2,102));
        reject(()->another.consume(callback(a.state),REDIRECT,ISSUER,NOW+1,101));
        reject(()->grant(another));
        var expired=new AxeNativeAuthorizationAttempt(NOW,100);
        reject(()->expired.consume(callback(expired.state),REDIRECT,ISSUER,NOW+1,300_100));
        var rollback=new AxeNativeAuthorizationAttempt(NOW,100);
        reject(()->rollback.consume(callback(rollback.state),REDIRECT,ISSUER,NOW-1,101));
        var wrong=grant(new AxeNativeAuthorizationAttempt(NOW,100));
        reject(()->wrong.exchangeBody(proof(HASH,NOW+1),x->"AQ","axe-despacho-android",NOW+2,102));
        reject(()->wrong.codeHash());
        var stale=grant(new AxeNativeAuthorizationAttempt(NOW,100));
        reject(()->stale.exchangeBody(proof(stale.codeHash(),NOW+1),x->"AQ","axe-despacho-android",NOW+60_001,60_101));
        var failed=grant(new AxeNativeAuthorizationAttempt(NOW,100));
        var failedProof=proof(failed.codeHash(),NOW+1);
        reject(()->failed.exchangeBody(failedProof,x->{throw new IllegalArgumentException("Signing failed");},"axe-despacho-android",NOW+2,102));
        reject(()->failed.exchangeBody(failedProof,x->"AQ","axe-despacho-android",NOW+2,102));
        var blocked=grant(new AxeNativeAuthorizationAttempt(NOW,100));
        var blockedProof=proof(blocked.codeHash(),NOW+1);
        java.util.concurrent.atomic.AtomicBoolean signing=new java.util.concurrent.atomic.AtomicBoolean(false);
        try{
            AxeNativeHttpsExchange.exchangeGrant(blocked,blockedProof,x->{signing.set(true);return "AQ";},NOW+2,102);
            throw new AssertionError("Production gate failed");
        }catch(IllegalStateException expected){}
        check(!signing.get());
        reject(()->blocked.codeHash());
        System.out.println("PASS: native-generated PKCE, one-shot callback, proof binding, clocks and replay denial");
    }
}
