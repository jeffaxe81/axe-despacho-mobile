package com.axesistemas.axedespacho;

import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.atomic.AtomicInteger;

/**
 * Runs under ordinary JDK 21 in Android CI and directly executes the same
 * pure Java validator packaged into the APK. No network or fake app domain
 * needs to be registered for these synthetic callback tests.
 */
public final class AxeNativeCallbackGuardHarness {
    private static final long NOW = 1_800_000_000_000L;
    private static final String REDIRECT = "https://app.example.test/mobile/oauth/callback";
    private static final String ISSUER = "https://identity.example.test";
    private static final String STATE = "aBCDef123_4567890GHIjklMNOpqrSTUVWxyz0";
    private static final String CODE = "auth-code-123456789_abcdefghijklmnopqrstuvwxyz";
    private static final AxeNativePkceAttempt.Registration CLIENT=
        new AxeNativePkceAttempt.Registration("axe-despacho-android",ISSUER,REDIRECT);
    private static int assertions = 0;

    private static AxeNativeCallbackGuard.PendingAttempt pending() {
        return new AxeNativeCallbackGuard.PendingAttempt(STATE, NOW-1000L, NOW+120_000L);
    }
    private static String callback() {
        return REDIRECT + "?code=" + CODE + "&state=" + STATE + "&iss=" +
            URLEncoder.encode(ISSUER, StandardCharsets.UTF_8);
    }
    private static String use(String uri, AxeNativeCallbackGuard.PendingAttempt attempt) {
        return AxeNativeCallbackGuard.validateAndConsume(uri, REDIRECT, ISSUER, attempt, NOW);
    }
    private static void ok(boolean value, String name) {
        assertions++;
        if (!value) throw new AssertionError(name);
    }
    private static void rejected(Runnable action, String name) {
        assertions++;
        try {
            action.run();
        } catch (IllegalArgumentException expected) {
            ok(!String.valueOf(expected.getMessage()).contains(CODE), name+" must not log code");
            return;
        }
        throw new AssertionError(name+": expected rejection");
    }
    private static void rejectCallback(String callback, String label) {
        AxeNativeCallbackGuard.PendingAttempt attempt = pending();
        rejected(()->use(callback, attempt),label);
        ok(attempt.isConsumed(),label+" must burn state");
        rejected(()->use(AxeNativeCallbackGuardHarness.callback(), attempt),
            label+" cannot reuse the pending state");
    }

    public static void main(String[] args) throws Exception {
        for(String bad:new String[]{null,"","a b","x\n","x".repeat(129),"app/other"})
            rejected(()->new AxeNativePkceAttempt.Registration(bad,ISSUER,REDIRECT),"invalid client");
        rejected(()->new AxeNativePkceAttempt.Registration("app","http://identity.example.test",REDIRECT),"issuer");
        rejected(()->new AxeNativePkceAttempt.Registration("app",ISSUER,REDIRECT+"?override=1"),"app link");
        for(AxeNativePkceAttempt.Registration other:new AxeNativePkceAttempt.Registration[]{
            new AxeNativePkceAttempt.Registration("different",ISSUER,REDIRECT),
            new AxeNativePkceAttempt.Registration(CLIENT.clientId,"https://other.example.test",REDIRECT),
            new AxeNativePkceAttempt.Registration(CLIENT.clientId,ISSUER,REDIRECT+"/other")}){
            try(AxeNativePkceAttempt started=AxeNativePkceAttempt.create(CLIENT,NOW)){
                String actual=callback().replace(STATE,started.state());
                rejected(()->started.consumeForExchange(actual,NOW+1,other,(c,v)->{throw new AssertionError();}),"registration changed");
                rejected(()->started.consumeForExchange(actual,NOW+2,CLIENT,(c,v)->{}),"registration mismatch consumed");
            }
        }
        System.out.println("NATIVE_REGISTRATION_BINDING_PASS");
        AxeNativeCallbackGuard.PendingAttempt success = pending();
        ok(CODE.equals(use(callback(),success)),"accept expected code/state/issuer");
        ok(success.isConsumed(),"success burns state");
        rejected(()->use(callback(),success),"replayed valid callback");

        // Parse strict raw query keys: encoded keys, duplicates, extras,
        // fragments, empty code and alternate authority are forbidden.
        String[] bad = {
            callback() + "&extra=1",
            callback() + "&code=" + CODE,
            callback() + "&state=" + STATE,
            callback() + "&iss=" + URLEncoder.encode(ISSUER,StandardCharsets.UTF_8),
            callback().replace("code=", "c%6Fde="),
            callback().replace("state=", "st%61te="),
            callback().replace("iss=", "i%73s="),
            callback().replace("code="+CODE,"code="),
            callback().replace(CODE,"too-short"),
            callback().replace("state="+STATE,"state="+"z".repeat(43)),
            callback().replace("iss="+URLEncoder.encode(ISSUER,StandardCharsets.UTF_8),
                "iss="+URLEncoder.encode("https://identity.attacker.test",StandardCharsets.UTF_8)),
            callback().replace("code="+CODE,"code=abc%GG"),
            callback().replace("code="+CODE,"code=abc%FF"),
            callback().replace("code="+CODE,"code=abc+def"),
            callback().replace("code="+CODE,"code="+CODE+"="),
            callback().replace("?code=", "?unexpected=1&code="),
            callback().replace("?code=", "??code="),
            callback() + "#fragment",
            callback().replace("https://app.example.test","http://app.example.test"),
            callback().replace("https://app.example.test","https://evil.example.test"),
            callback().replace("https://app.example.test","https://user@app.example.test"),
            callback().replace("https://app.example.test","https://app.example.test:443"),
            callback().replace("/mobile/oauth/callback","/mobile/oauth/other"),
            callback().replace("/mobile/oauth/callback","/mobile/oauth/%63allback"),
            callback().replace("/mobile/oauth/callback","/mobile/../mobile/oauth/callback"),
            callback().replace("https://app.example.test","https://APP.EXAMPLE.TEST"),
            callback().replace("?code=", "?code=xyz&code="),
            callback().replace("&iss=", "&iss=https%3A%2F%2Fidentity.example.test%2Fadmin&again="),
            callback().substring(0, callback().indexOf("&iss=")),
            callback().replace("code="+CODE,"code="+("a".repeat(257))),
            callback().replace("code="+CODE,"code="+("a".repeat(31))),
            callback().replace("code="+CODE,"code=../../../etc/passwd"),
            callback().replace("code="+CODE,"code=%00"),
            callback().replace("code="+CODE,"code=%0A"),
            callback().replace("code="+CODE,"code=%F0%9F%8C%80"),
            callback().replace("code="+CODE,"code="+("a".repeat(4097))),
            callback().replace("code="+CODE,"code=abc\nxyz"),
        };
        for (int i=0;i<bad.length;i++) rejectCallback(bad[i],"invalid callback variant "+i);
        rejectCallback(null,"null callback");

        // Missing, invalid, expired or premature state must fail closed.
        rejected(()->new AxeNativeCallbackGuard.PendingAttempt("tiny",NOW,NOW+1000),
            "short state");
        rejected(()->new AxeNativeCallbackGuard.PendingAttempt(STATE,NOW,NOW-1),
            "negative lifetime");
        rejected(()->new AxeNativeCallbackGuard.PendingAttempt(STATE,NOW,NOW+301_000),
            "long-lived attempt");
        rejected(()->new AxeNativeCallbackGuard.PendingAttempt(STATE,0,NOW+1000),
            "invalid clock");
        AxeNativeCallbackGuard.PendingAttempt expired=pending();
        rejected(()->AxeNativeCallbackGuard.validateAndConsume(
            callback(),REDIRECT,ISSUER,expired,NOW+120_000),"expired");
        ok(expired.isConsumed(),"expired burns state");
        AxeNativeCallbackGuard.PendingAttempt premature=pending();
        rejected(()->AxeNativeCallbackGuard.validateAndConsume(
            callback(),REDIRECT,ISSUER,premature,NOW-5000),"clock rollback");
        ok(premature.isConsumed(),"clock rollback burns state");

        // An attacker-controlled issuer/redirect cannot take ownership of
        // the registered App Link or identity server.
        for (String badRedirect: new String[] {
            "http://app.example.test/mobile/oauth/callback",
            "https://localhost/mobile/oauth/callback",
            "https://app.example.test:8443/mobile/oauth/callback",
            "https://app.example.test/mobile/oauth/%63allback",
            "https://app.example.test/",
            "https://app.example.test/mobile/oauth/../callback",
            "https://x@app.example.test/mobile/oauth/callback",
            "https://app.example.test/mobile/oauth/callback?x=1",
        }) {
            AxeNativeCallbackGuard.PendingAttempt pending=pending();
            rejected(()->AxeNativeCallbackGuard.validateAndConsume(
                callback(),badRedirect,ISSUER,pending,NOW),"bad registered redirect");
        }
        for (String badIssuer: new String[] {
            "http://identity.example.test",
            "https://identity.example.test/other",
            "https://identity.example.test/",
            "https://192.0.2.1",
            "https://IDENTITY.example.test",
            "https://identity.example.test?foo=1",
            "https://identity.example.test:443",
            "https://user@identity.example.test",
            "https://localhost",
            "https://identity.example.test#fragment",
        }) {
            AxeNativeCallbackGuard.PendingAttempt pending=pending();
            rejected(()->AxeNativeCallbackGuard.validateAndConsume(
                callback(),REDIRECT,badIssuer,pending,NOW),"bad registered issuer");
        }

        // Both callbacks contend for a single PendingAttempt, with no race
        // that could accept the same state twice.
        AxeNativeCallbackGuard.PendingAttempt shared=pending();
        final int workers=32;
        AtomicInteger accepted=new AtomicInteger(),denied=new AtomicInteger();
        CountDownLatch ready=new CountDownLatch(workers),start=new CountDownLatch(1);
        Thread[] threads=new Thread[workers];
        for (int i=0;i<workers;i++) {
            threads[i]=new Thread(()->{
                ready.countDown();
                try {
                    start.await();
                    if (CODE.equals(use(callback(),shared))) accepted.incrementAndGet();
                } catch(IllegalArgumentException ignored) {
                    denied.incrementAndGet();
                } catch(InterruptedException ignored) {
                    Thread.currentThread().interrupt();
                }
            });
            threads[i].start();
        }
        ready.await();
        start.countDown();
        for(Thread thread:threads)thread.join();
        ok(accepted.get()==1,"exactly one callback accepted with 32 threads");
        ok(denied.get()==workers-1,"all other callbacks rejected");
        ok(shared.isConsumed(),"raced state consumed");

        // Real native PKCE handoff: verifier stays inside the exchange call,
        // matches the published challenge and is wiped even on a lost response.
        AxeNativePkceAttempt attempt=AxeNativePkceAttempt.create(CLIENT,NOW);
        String dynamic=REDIRECT+"?code="+CODE+"&state="+attempt.state()+"&iss="+
            URLEncoder.encode(ISSUER,StandardCharsets.UTF_8);
        final byte[][] captured={null};
        attempt.consumeForExchange(dynamic,NOW+1,CLIENT,(code,verifier)->{
            ok(CODE.equals(code),"exchange sees only validated code");
            ok(attempt.challenge().equals(java.util.Base64.getUrlEncoder().withoutPadding().encodeToString(
                java.security.MessageDigest.getInstance("SHA-256").digest(verifier))),"verifier binds to challenge");
            captured[0]=verifier;
        });
        ok(captured[0]!=null && java.util.Arrays.equals(captured[0],new byte[captured[0].length]),"verifier wiped");
        rejected(()->attempt.consumeForExchange(dynamic,NOW+2,CLIENT,(c,v)->{}),"handoff replay");
        AxeNativePkceAttempt cancelled=AxeNativePkceAttempt.create(CLIENT,NOW);
        cancelled.close();
        rejected(()->cancelled.consumeForExchange(dynamic,NOW+1,CLIENT,(c,v)->{}),"cancelled handoff");
        AxeNativePkceAttempt failed=AxeNativePkceAttempt.create(CLIENT,NOW);
        String failedCallback=dynamic.replace(attempt.state(),failed.state());
        rejected(()->failed.consumeForExchange(failedCallback,NOW+1,CLIENT,(c,v)->{
            captured[0]=v;throw new IllegalStateException("synthetic transport failure");
        }),"failed exchange cannot replay");
        ok(java.util.Arrays.equals(captured[0],new byte[captured[0].length]),"failed exchange verifier wiped");
        rejected(()->failed.consumeForExchange(failedCallback,NOW+2,CLIENT,(c,v)->{}),"failed exchange burnt");
        AxeNativePkceAttempt mismatchedAttempt=AxeNativePkceAttempt.create(CLIENT,NOW);
        rejected(()->mismatchedAttempt.consumeForExchange(dynamic,NOW+1,CLIENT,(c,v)->{throw new AssertionError("mismatched state reached exchange");}),"wrong state");
        rejected(()->mismatchedAttempt.consumeForExchange(dynamic.replace(attempt.state(),mismatchedAttempt.state()),NOW+2,CLIENT,(c,v)->{}),"bad callback burnt verifier");
        AxeNativePkceAttempt expiredHandoff=AxeNativePkceAttempt.create(CLIENT,NOW);
        String expiredCallback=dynamic.replace(attempt.state(),expiredHandoff.state());
        rejected(()->expiredHandoff.consumeForExchange(expiredCallback,NOW+300_000,CLIENT,(c,v)->{}),"expired handoff");
        rejected(()->expiredHandoff.consumeForExchange(expiredCallback,NOW+1,CLIENT,(c,v)->{}),"expired handoff cannot be restored by clock rollback");
        AxeNativePkceAttempt race=AxeNativePkceAttempt.create(CLIENT,NOW);
        String raceCallback=dynamic.replace(attempt.state(),race.state());
        AtomicInteger exchanges=new AtomicInteger();
        CountDownLatch handoffStart=new CountDownLatch(1);
        Thread[] contenders=new Thread[32];
        for(int i=0;i<contenders.length;i++){
            contenders[i]=new Thread(()->{
                try { handoffStart.await();race.consumeForExchange(raceCallback,NOW+1,CLIENT,(c,v)->{exchanges.incrementAndGet();}); }
                catch(IllegalArgumentException ignored){}
                catch(InterruptedException ignored){Thread.currentThread().interrupt();}
            });contenders[i].start();
        }
        handoffStart.countDown();
        for(Thread contender:contenders)contender.join();
        ok(exchanges.get()==1,"32-way PKCE exchange handoff is single-use");

        // A public-only fixture signed by Central-compatible Node crypto.
        byte[] vectorSpki=java.util.Base64.getUrlDecoder().decode("MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAELxdy3wdgr70uR1Rtrgt3iPYm4hxJJ70glArTc7sIfKKom4TsTy0jx9wHo8rtPU1kiP4_SLFGkm5STuVu475S8w");
        String vectorId=AxeNativeDeviceProof.fingerprint(vectorSpki);
        ok(vectorId.equals("nJdCU6N6v0nAr3a02zOgNGVXoLUXvQDzq4GH9lYz_JQ"),"Central/Android fingerprint vector");
        byte[] wire=AxeNativeDeviceProof.message("pkce-exchange","A".repeat(43),vectorId,31,44,55,"B".repeat(43));
        ok(java.util.HexFormat.of().formatHex(java.security.MessageDigest.getInstance("SHA-256").digest(wire))
            .equals("c8440b7140a3deba8dd07b6117c06581123f5413cdf4c38df0d0e4fbb4dfa06b"),"Central/Android wire digest vector");
        java.security.PublicKey vectorKey=java.security.KeyFactory.getInstance("EC")
            .generatePublic(new java.security.spec.X509EncodedKeySpec(vectorSpki));
        java.security.Signature vectorVerifier=java.security.Signature.getInstance("SHA256withECDSA");
        vectorVerifier.initVerify(vectorKey);vectorVerifier.update(wire);
        byte[] vectorSignature=java.util.Base64.getUrlDecoder().decode("MEUCIQDkE1LItO55Bxd4lnPRcPUVb6CRXu-ws1lWbqfxN7kMBgIgTJZn-LPCBPEFLroCMVPtSX7BVgDKOtcw4xPeAlzDA20");
        ok(vectorVerifier.verify(vectorSignature),"Central signature vector accepted by Java");
        vectorVerifier.initVerify(vectorKey);
        vectorVerifier.update(AxeNativeDeviceProof.message("session-rotate","A".repeat(43),vectorId,31,44,55,"-"));
        ok(!vectorVerifier.verify(vectorSignature),"signature cannot cross operations");
        byte[] rfcVerifier="dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk".getBytes(StandardCharsets.US_ASCII);
        ok(AxeNativeDeviceProof.challenge(rfcVerifier).equals("E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM"),"RFC PKCE challenge vector");

        byte[] requestWire=AxeNativeDeviceProof.challengeMessage("session-probe","A".repeat(43),vectorId,31,44,55,"Q".repeat(43));
        ok(java.util.HexFormat.of().formatHex(java.security.MessageDigest.getInstance("SHA-256").digest(requestWire))
            .equals("0aeb450212c52dcde0fbd29764cfe8e9a4dc55f963d78f63862ffd03376c157a"),"Central/Android request nonce wire vector");
        rejected(()->{try{AxeNativeDeviceProof.challengeMessage("session-probe","A".repeat(43),vectorId,31,44,55,"B".repeat(43));}catch(IllegalArgumentException expected){throw expected;}catch(Exception unexpected){throw new AssertionError(unexpected);}},"noncanonical nonce");
        ok(!java.util.Arrays.equals(requestWire,AxeNativeDeviceProof.challengeMessage("session-probe","A".repeat(43),vectorId,31,44,55,"A".repeat(43))),"nonce bound");
        ok(!java.util.Arrays.equals(requestWire,AxeNativeDeviceProof.challengeMessage("enrollment-confirm","A".repeat(43),vectorId,31,44,55,"Q".repeat(43))),"operation bound");
        System.out.println("PASS: "+assertions+" native callback assertions; strict issuer/state/URL, expiry, one-shot and 32-way race.");
    }
}
