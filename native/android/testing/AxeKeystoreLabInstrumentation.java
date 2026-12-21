package com.axesistemas.axedespacho;

import android.app.Activity;
import android.app.Instrumentation;
import android.content.Context;
import android.content.pm.ApplicationInfo;
import android.os.Bundle;

import java.nio.charset.StandardCharsets;
import java.security.KeyFactory;
import java.security.Signature;
import java.security.spec.X509EncodedKeySpec;
import java.util.Arrays;
import java.util.Base64;

/** Debug-source-set instrumentation. Synthetic data only; no network or WebView. */
public final class AxeKeystoreLabInstrumentation extends Instrumentation {
    @Override public void onCreate(Bundle arguments) {
        super.onCreate(arguments);
        start();
    }
    private static void check(boolean valid) {
        if (!valid) throw new IllegalStateException("Synthetic Keystore assertion failed");
    }
    private interface Checked { void run() throws Exception; }
    private static void rejects(Checked action) throws Exception {
        boolean denied=false;
        try { action.run(); } catch (Exception expected) { denied=true; }
        check(denied);
    }
    @Override public void onStart() {
        Bundle result=new Bundle();
        Context context=getTargetContext();
        String phase="debug-gate";
        byte[] first="synthetic-session-only".getBytes(StandardCharsets.UTF_8);
        byte[] second="synthetic-replacement".getBytes(StandardCharsets.UTF_8);
        boolean success=false;
        boolean debug=false;
        try {
            debug=(context.getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE)!=0;
            check(debug);
            phase="field-build-policy";
            com.getcapacitor.JSObject status=AxeNativeFieldPlugin.unavailableStatus();
            check(status.length()==2 && Boolean.FALSE.equals(status.opt("ready")) && Boolean.TRUE.equals(status.opt("buildDisabled")));
            phase="clean";
            AxeNativeSessionVault.clear(context);
            AxeDeviceProofSigner.clearLabKey(context);
            phase="aes-gcm-roundtrip";
            AxeNativeSessionVault.storeTrustedNativeOnly(context,first);
            check(AxeNativeSessionVault.hasEncryptedData(context));
            byte[] restored=AxeNativeSessionVault.readTrustedNativeOnly(context);
            try { check(Arrays.equals(first,restored)); } finally { Arrays.fill(restored,(byte)0); }
            String iv=context.getSharedPreferences("axe_despacho_native_session_cipher_v1",Context.MODE_PRIVATE).getString("iv","");
            AxeNativeSessionVault.storeTrustedNativeOnly(context,second);
            check(!iv.equals(context.getSharedPreferences("axe_despacho_native_session_cipher_v1",Context.MODE_PRIVATE).getString("iv","")));
            restored=AxeNativeSessionVault.readTrustedNativeOnly(context);
            try { check(Arrays.equals(second,restored)); } finally { Arrays.fill(restored,(byte)0); }
            phase="tamper";
            check(context.getSharedPreferences("axe_despacho_native_session_cipher_v1",Context.MODE_PRIVATE).edit().putString("cipher","AAAA").commit());
            rejects(()->AxeNativeSessionVault.readTrustedNativeOnly(context));
            check(!AxeNativeSessionVault.hasEncryptedData(context));
            phase="typed-session-vault";
            long stored=1_800_000_000_000L;
            String handle="AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA";
            AxeNativeHttpsExchange.Session session=new AxeNativeHttpsExchange.Session(handle,stored+900_000L);
            AxeNativeSessionVault.storeExchangeSession(context,session,stored);
            AxeNativeHttpsExchange.Session recovered=AxeNativeSessionVault.readExchangeSession(context,stored+1L);
            check(handle.equals(recovered.handle)&&recovered.expiresAtMs==session.expiresAtMs);
            rejects(()->AxeNativeSessionVault.readExchangeSession(context,stored+900_000L));
            check(!AxeNativeSessionVault.hasEncryptedData(context));
            AxeNativeSessionVault.storeExchangeSession(context,session,stored);
            rejects(()->AxeNativeSessionVault.readExchangeSession(context,stored-1L));
            check(!AxeNativeSessionVault.hasEncryptedData(context));
            rejects(()->AxeNativeSessionVault.storeExchangeSession(context,
                new AxeNativeHttpsExchange.Session("BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB",stored+900_000L),stored));
            rejects(()->AxeNativeSessionVault.exchangeAndStore(context,handle,handle,handle,"AA"));
            check(!AxeNativeSessionVault.hasEncryptedData(context));
            phase="field-policy";
            long wall=System.currentTimeMillis();
            AxeNativeSessionVault.storeExchangeSession(context,new AxeNativeHttpsExchange.Session(handle,wall+900_000L),wall);
            check(!AxeNativeAuthPolicy.isOperationalLoginReady());
            String expectedScope="31:44:55:"+(wall+900_000L)+":false";
            // Debug-only predicates exercise the same lifecycle-bound facade as the bridge.
            java.util.function.BooleanSupplier foreground=()->true;
            rejects(()->AxeNativeFieldOperations.identity(context,foreground));
            rejects(()->AxeNativeFieldOperations.gps(context,null,expectedScope,foreground));
            rejects(()->AxeNativeFieldOperations.snapshot(context,expectedScope,foreground));
            rejects(()->AxeNativeFieldOperations.commandAndSnapshot(context,1,"accept",1,"",expectedScope,foreground));
            // A stale lifecycle must be checked on every facade entry, before
            // the policy or vault can authorize any I/O.
            java.util.concurrent.atomic.AtomicInteger lifecycleChecks=new java.util.concurrent.atomic.AtomicInteger();
            java.util.function.BooleanSupplier paused=()->{lifecycleChecks.incrementAndGet();return false;};
            rejects(()->AxeNativeFieldOperations.identity(context,paused));
            rejects(()->AxeNativeFieldOperations.gps(context,null,expectedScope,paused));
            rejects(()->AxeNativeFieldOperations.snapshot(context,expectedScope,paused));
            rejects(()->AxeNativeFieldOperations.commandAndSnapshot(context,1,"accept",1,"",expectedScope,paused));
            check(lifecycleChecks.get()==4);
            check(handle.equals(AxeNativeSessionVault.readExchangeSession(context,wall+1L).handle));
            AxeNativeSessionVault.clear(context);
            phase="native-gps-fix";
            android.location.Location fix=new android.location.Location("gps");
            long gpsWall=1_800_000_000_000L,gpsElapsed=100_000_000_000L;
            fix.setLatitude(-27.6);fix.setLongitude(-48.6);fix.setAccuracy(12f);
            fix.setTime(gpsWall-1000);fix.setElapsedRealtimeNanos(gpsElapsed-1_000_000_000L);
            check(AxeNativeGpsFix.isUsable(fix,gpsWall,gpsElapsed));
            check(AxeNativeGpsFix.isOperational(fix,gpsWall,gpsElapsed));
            fix.setProvider("network");
            check(!AxeNativeGpsFix.isOperational(fix,gpsWall,gpsElapsed));
            fix.setProvider("gps");
            fix.setMock(true);
            check(!AxeNativeGpsFix.isOperational(fix,gpsWall,gpsElapsed));
            fix.setMock(false);
            fix.setElapsedRealtimeNanos(gpsElapsed-10_000_000_000L);
            check(!AxeNativeGpsFix.isOperational(fix,gpsWall,gpsElapsed));
            fix.setElapsedRealtimeNanos(gpsElapsed-1_000_000_000L);
            fix.setAccuracy(251f);
            check(!AxeNativeGpsFix.isUsable(fix,gpsWall,gpsElapsed));
            fix.setAccuracy(250f);
            check(AxeNativeGpsFix.isUsable(fix,gpsWall,gpsElapsed));
            fix.setElapsedRealtimeNanos(gpsElapsed-30_000_000_001L);
            check(!AxeNativeGpsFix.isUsable(fix,gpsWall,gpsElapsed));
            fix.setElapsedRealtimeNanos(gpsElapsed+1L);
            check(!AxeNativeGpsFix.isUsable(fix,gpsWall,gpsElapsed));
            fix.setElapsedRealtimeNanos(gpsElapsed-1_000_000_000L);
            fix.setTime(gpsWall+1);
            check(!AxeNativeGpsFix.isUsable(fix,gpsWall,gpsElapsed));
            fix.setTime(gpsWall-1000);fix.setLatitude(Double.NaN);
            check(!AxeNativeGpsFix.isUsable(fix,gpsWall,gpsElapsed));
            phase="ecdsa";
            String publicKey=AxeDeviceProofSigner.provisionLabKey(context);
            rejects(()->AxeDeviceProofSigner.provisionLabKey(context));
            String nonce="AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA";
            String device="aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
            String code="bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb";
            long now=1_800_000_000_000L;
            String signature=AxeDeviceProofSigner.signLabChallenge(context,nonce,device,31,44,55,code,now,now+60_000,now);
            Signature verifier=Signature.getInstance("SHA256withECDSA");
            verifier.initVerify(KeyFactory.getInstance("EC").generatePublic(new X509EncodedKeySpec(Base64.getUrlDecoder().decode(publicKey))));
            verifier.update(AxeDeviceProofMessage.encode(nonce,device,31,44,55,code,now,now+60_000));
            check(verifier.verify(Base64.getUrlDecoder().decode(signature)));
            rejects(()->AxeDeviceProofSigner.signLabChallenge(context,nonce,device,31,44,55,code,now,now+60_000,now+60_000));
            phase="native-pkce-keystore";
            var attempt=new AxeNativeAuthorizationAttempt(now,100);
            String redirect="https://app.axe.example/mobile/oauth/callback";
            String issuer="https://identity.axe.example";
            var grant=attempt.consume(redirect+"?code="+nonce+"&state="+attempt.state+"&iss="+issuer,redirect,issuer,now+1,101);
            var proof=new AxeNativeAuthorizationAttempt.Proof(nonce,device,31,44,55,grant.codeHash(),now+1,now+60_001);
            byte[] body=grant.exchangeBody(proof,p->AxeDeviceProofSigner.signLabChallenge(context,
                p.nonce,p.deviceHash,p.user,p.organization,p.team,p.codeHash,p.issued,p.expires,now+2),
                "axe-despacho-android",now+2,102);
            try {
                org.json.JSONObject wire=new org.json.JSONObject(new String(body,StandardCharsets.US_ASCII));
                String actualChallenge=Base64.getUrlEncoder().withoutPadding().encodeToString(
                    java.security.MessageDigest.getInstance("SHA-256").digest(wire.getString("codeVerifier").getBytes(StandardCharsets.US_ASCII)));
                check(attempt.challenge.equals(actualChallenge));
                verifier.initVerify(KeyFactory.getInstance("EC").generatePublic(new X509EncodedKeySpec(Base64.getUrlDecoder().decode(publicKey))));
                verifier.update(proof.message());
                check(verifier.verify(Base64.getUrlDecoder().decode(wire.getString("signature"))));
            } finally { Arrays.fill(body,(byte)0); }
            rejects(()->grant.codeHash());
            phase="native-grant-vault-gate";
            var gatedAttempt=new AxeNativeAuthorizationAttempt(now,100);
            var gatedGrant=gatedAttempt.consume(redirect+"?code="+nonce+"&state="+gatedAttempt.state+"&iss="+issuer,redirect,issuer,now+1,101);
            var gatedProof=new AxeNativeAuthorizationAttempt.Proof(nonce,device,31,44,55,gatedGrant.codeHash(),now+1,now+60_001);
            java.util.concurrent.atomic.AtomicBoolean signerInvoked=new java.util.concurrent.atomic.AtomicBoolean(false);
            rejects(()->AxeNativeSessionVault.exchangeGrantAndStore(context,gatedGrant,gatedProof,p->{
                signerInvoked.set(true);return "AQ";
            }));
            check(!signerInvoked.get());
            rejects(()->gatedGrant.codeHash());
            check(!AxeNativeSessionVault.hasEncryptedData(context));
            // Strict synthetic exchange response flows into the real encrypted vault.
            byte[] reply=("{\"handle\":\""+nonce+"\",\"expiresAtMs\":"+(now+900_000L)+"}").getBytes(StandardCharsets.US_ASCII);
            try {
                var confirmed=AxeNativeHttpsExchange.response(reply,now,now+2);
                AxeNativeSessionVault.storeExchangeSession(context,confirmed,now+2);
                var read=AxeNativeSessionVault.readExchangeSession(context,now+3);
                check(confirmed.handle.equals(read.handle)&&confirmed.expiresAtMs==read.expiresAtMs);
                AxeNativeSessionVault.clear(context);
            }finally{Arrays.fill(reply,(byte)0);}
            phase="delete";
            AxeDeviceProofSigner.clearLabKey(context);
            rejects(()->AxeDeviceProofSigner.signLabChallenge(context,nonce,device,31,44,55,code,now,now+60_000,now));
            AxeNativeSessionVault.clear(context);
            rejects(()->AxeNativeSessionVault.readTrustedNativeOnly(context));
            success=true;
        } catch(Exception failure) {
            result.putString("failure_phase",phase);
        } finally {
            Arrays.fill(first,(byte)0);Arrays.fill(second,(byte)0);
            if(debug) {
                try { AxeNativeSessionVault.clear(context); } catch(Exception failure){success=false;}
                try { AxeDeviceProofSigner.clearLabKey(context); } catch(Exception failure){success=false;}
            }
            result.putString("axe_keystore_lab",success?"PASS":"FAIL");
            finish(success?Activity.RESULT_OK:Activity.RESULT_CANCELED,result);
        }
    }
}
