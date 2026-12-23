package com.axesistemas.axedespacho;

import android.content.Context;
import android.content.pm.ApplicationInfo;
import android.os.SystemClock;
import androidx.test.platform.app.InstrumentationRegistry;
import org.junit.Test;
import org.json.JSONObject;
import java.io.*;
import java.net.*;
import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import java.security.cert.CertificateFactory;
import java.security.cert.X509Certificate;
import javax.net.ssl.*;
import java.util.*;
import java.util.concurrent.*;
import static org.junit.Assert.*;

/** ONLY installed into src/androidTest by the integration branch workflow.
 * No class, socket, fixture capability or operational login in the app APK. */
public final class AxeCentralLoopbackTest {
    private static final int PORT=18765, TLS_PORT=18766, LIMIT=16*1024;
    private static final String NATIVE="/api/mobile-homologation";
    private static final String REDIRECT=AxeNativeLabTransport.LAB.redirect;
    private static final String ISSUER=AxeNativeLabTransport.LAB.issuer;
    private static final Set<String> PATHS=new HashSet<>(Arrays.asList(
        "/fixture/begin","/fixture/confirm","/fixture/approve","/fixture/authorize","/fixture/revoke",
        "/fixture/team-active","/fixture/gps","/fixture/logout","/fixture/evidence",
        NATIVE+"/exchange",NATIVE+"/session/challenge",NATIVE+"/session/probe",NATIVE+"/session/rotate",NATIVE+"/session/revoke",NATIVE+"/session/revoke-confirm"));
    private String capability;
    private SSLSocketFactory tlsFactory;
    private byte[] exchangeRequest,probeRequest;
    private String exchangeStage="NOT_DISPATCHED";
    private int exchangeStatus=0;
    private String expiryClass="NONE";
    private static String exceptionKind(Throwable t) {
        // Fixed classes only; no message, callback, key or response logged.
        if(t instanceof IllegalArgumentException)return "ARGUMENT";
        if(t instanceof IllegalStateException)return "STATE";
        if(t instanceof java.io.IOException)return "IO";
        if(t instanceof LinkageError)return "LINKAGE";
        if(t instanceof AssertionError)return "ASSERTION";
        return "OTHER";
    }
    private void noteExchangeReply(Reply reply){
        exchangeStatus=reply.status;exchangeStage="HTTP_RESPONSE";
        if(reply.status!=200)return;
        try{
            long remaining=reply.json().getLong("expiresAtMs")-System.currentTimeMillis();
            expiryClass=remaining<=0?"EXPIRED":remaining>900_000L?"EXCESSIVE":"VALID";
        }catch(Exception malformed){expiryClass="MALFORMED";}
    }
    private static JSONObject obj(String k,Object v) throws Exception {return new JSONObject().put(k,v);}
    private static JSONObject proof(AxeNativeDeviceKey.Proof p) throws Exception {
        return obj("publicKeySpki",p.publicKeySpki).put("signature",p.signature);
    }
    private static String line(InputStream in) throws IOException {
        ByteArrayOutputStream line=new ByteArrayOutputStream();
        while(line.size()<4096){
            int b=in.read();if(b<0)throw new EOFException("Loopback response interrupted");
            if(b=='\r'){if(in.read()!='\n')throw new IOException("Invalid HTTP line");return line.toString("US-ASCII");}
            if(b=='\n')throw new IOException("Invalid HTTP line");line.write(b);
        }
        throw new IOException("Oversized HTTP line");
    }
    private static final class Reply{
        final int status;final byte[] body;
        Reply(int status,byte[] body){this.status=status;this.body=body;}
        JSONObject json() throws Exception {return new JSONObject(new String(body,StandardCharsets.UTF_8));}
    }
    // Trust only the per-job laboratory CA, never the system trust store or
    // an accept-all verifier. This code is excluded from the application APK.
    private static SSLSocketFactory labTrust(String encoded) throws Exception {
        if(encoded==null||encoded.length()>4096||!encoded.matches("[A-Za-z0-9+/=]+"))
            throw new IllegalArgumentException("Missing laboratory CA");
        byte[] der=Base64.getDecoder().decode(encoded);
        X509Certificate ca;
        try(ByteArrayInputStream stream=new ByteArrayInputStream(der)){
            ca=(X509Certificate)CertificateFactory.getInstance("X.509").generateCertificate(stream);
            if(stream.available()!=0||ca.getBasicConstraints()<0)throw new IllegalArgumentException("Invalid laboratory CA");
        }
        ca.checkValidity();
        KeyStore trust=KeyStore.getInstance(KeyStore.getDefaultType());trust.load(null,null);
        trust.setCertificateEntry("axe-ci-lab-ca",ca);
        TrustManagerFactory manager=TrustManagerFactory.getInstance(TrustManagerFactory.getDefaultAlgorithm());
        manager.init(trust);
        SSLContext ssl=SSLContext.getInstance("TLS");ssl.init(null,manager.getTrustManagers(),null);
        return ssl.getSocketFactory();
    }
    private static SSLSocket connectTls(SSLSocketFactory factory,String expectedHost) throws Exception {
        Socket raw=new Socket();
        try{
            // The TCP destination can never be supplied by a callback or WebView.
            raw.connect(new InetSocketAddress(InetAddress.getByAddress(new byte[]{127,0,0,1}),TLS_PORT),3000);
            SSLSocket tls=(SSLSocket)factory.createSocket(raw,expectedHost,TLS_PORT,true);
            tls.setSoTimeout(12000);
            SSLParameters parameters=tls.getSSLParameters();
            parameters.setEndpointIdentificationAlgorithm("HTTPS");tls.setSSLParameters(parameters);
            tls.startHandshake();
            // In addition to PKIX and HTTPS identity verification, require the
            // literal expected SAN. No Common Name fallback or global override.
            X509Certificate leaf=(X509Certificate)tls.getSession().getPeerCertificates()[0];
            boolean matched=false;
            Collection<List<?>> names=leaf.getSubjectAlternativeNames();
            if(names!=null)for(List<?> name:names){
                if(name.size()>=2&&Integer.valueOf(7).equals(name.get(0))&&expectedHost.equals(name.get(1)))matched=true;
            }
            if(!matched)throw new SSLPeerUnverifiedException("Laboratory endpoint SAN mismatch");
            String protocol=tls.getSession().getProtocol();
            if(!protocol.equals("TLSv1.2")&&!protocol.equals("TLSv1.3"))throw new SSLException("Invalid TLS protocol");
            return tls;
        }catch(Exception failed){try{raw.close();}catch(IOException ignored){}throw failed;}
    }
    private static void requireRejectedTls(SSLSocketFactory factory,String host) throws Exception {
        boolean rejected=false;
        try(SSLSocket unexpected=connectTls(factory,host)){
            // Never send even a fixture capability over an untrusted connection.
        }catch(SSLException expected){rejected=true;}
        assertTrue("Expected TLS certificate or identity rejection",rejected);
    }
    // HTTPS over ADB reverse to the per-job relay. The relay forwards raw
    // bytes only to the existing Central fixture on runner loopback:18765.
    // Keep its fixed HTTP Host for the fixture's independent loopback gate.
    private Reply wire(String path,byte[] body) throws Exception {
        if(!PATHS.contains(path)||body.length>LIMIT||!capability.matches("[a-f0-9]{64}"))
            throw new IllegalArgumentException("Invalid lab request");
        if(tlsFactory==null)throw new IllegalStateException("Laboratory TLS not initialized");
        try(SSLSocket socket=connectTls(tlsFactory,"127.0.0.1")){
            OutputStream out=socket.getOutputStream();
            String headers="POST "+path+" HTTP/1.1\r\nHost: 127.0.0.1:"+PORT+
                "\r\nConnection: close\r\nContent-Type: application/json\r\nX-Axe-Android-Lab: "+capability+
                "\r\nContent-Length: "+body.length+"\r\n\r\n";
            out.write(headers.getBytes(StandardCharsets.US_ASCII));out.write(body);out.flush();
            InputStream in=new BufferedInputStream(socket.getInputStream());
            String status=line(in);
            if(!status.matches("HTTP/1\\.[01] [1-5][0-9]{2} .*"))throw new IOException("Invalid HTTP status");
            int code=Integer.parseInt(status.substring(9,12)),length=-1,headerBytes=0;
            String h;
            while(!(h=line(in)).isEmpty()){
                headerBytes+=h.length();if(headerBytes>LIMIT)throw new IOException("Oversized headers");
                String lower=h.toLowerCase(Locale.ROOT);
                if(lower.startsWith("transfer-encoding:"))throw new IOException("Unexpected transfer encoding");
                if(lower.startsWith("content-length:")){
                    if(length!=-1)throw new IOException("Duplicate content length");
                    length=Integer.parseInt(h.substring(h.indexOf(':')+1).trim());
                }
            }
            if(length<0||length>LIMIT)throw new IOException("Invalid response length");
            byte[] result=new byte[length];new DataInputStream(in).readFully(result);
            return new Reply(code,result);
        }
    }
    private Reply post(String path,JSONObject body) throws Exception {
        byte[] raw=body.toString().getBytes(StandardCharsets.UTF_8);
        try{return wire(path,raw);}finally{Arrays.fill(raw,(byte)0);}
    }
    private JSONObject ok(String path,JSONObject body) throws Exception {
        Reply r=post(path,body);assertEquals("Unexpected fixture status",200,r.status);return r.json();
    }
    private static void denied(Reply r){assertTrue("Expected authorization denial",r.status==401||r.status==403);}
    @FunctionalInterface interface Check {void run() throws Exception;}
    private static void fails(Check check) throws Exception{
        boolean rejected=false;try{check.run();}catch(Exception expected){rejected=true;}
        assertTrue("Expected fail-closed native operation",rejected);
    }
    @Test public void nativePkceRotationRevocationAndGpsReplay() throws Exception {
        Context context=InstrumentationRegistry.getInstrumentation().getTargetContext();
        assertFalse(AxeNativeAuthPolicy.verifiedReturn(context,AxeNativeLabTransport.LAB));
        capability=InstrumentationRegistry.getArguments().getString("labCapability","");
        assertTrue("Disposable debug runtime required",capability.matches("[a-f0-9]{64}")&&
            (context.getApplicationInfo().flags&ApplicationInfo.FLAG_DEBUGGABLE)!=0&&!AxeNativeAuthPolicy.isOperationalLoginReady(context));
        tlsFactory=labTrust(InstrumentationRegistry.getArguments().getString("labCaDer",""));
        requireRejectedTls(SSLContext.getDefault().getSocketFactory(),"127.0.0.1");
        requireRejectedTls(tlsFactory,"localhost");
        AxeNativeSessionVault.clear(context);
        try{
            String spki=AxeNativeDeviceKey.prepareEnrollmentPublicKey(),device=AxeNativeDeviceKey.prepareEnrollmentFingerprint();
            JSONObject enrollment=ok("/fixture/begin",obj("publicKeySpki",spki));
            assertTrue("Enrollment fingerprint mismatch",device.equals(enrollment.getString("deviceId")));
            long user=enrollment.getLong("userId"),org=enrollment.getLong("organizationId"),team=enrollment.getLong("teamId");
            String nonce=enrollment.getString("nonce");
            denied(post("/fixture/approve",obj("deviceId",device)));
            denied(post("/fixture/confirm",obj("nonce",nonce).put("proof",
                proof(AxeNativeDeviceKey.signEnrollmentChallenge(nonce,user,org,team+1)))));
            assertTrue(ok("/fixture/confirm",obj("nonce",nonce).put("proof",
                proof(AxeNativeDeviceKey.signEnrollmentChallenge(nonce,user,org,team)))).getBoolean("pendingApproval"));
            assertTrue(ok("/fixture/approve",obj("deviceId",device)).getBoolean("approved"));
            boolean[] clearDuringExchange={false};
            boolean[] loseRotationAck={false},loseRevocationBefore={false},loseRevocationAck={false};
            boolean[] loseConfirmBefore={false},loseConfirmAck={false},invalidateConfirmGeneration={false};
            AxeNativeLabTransport transport=new AxeNativeLabTransport(context,(path,body)->{
                boolean firstExchange=path.equals(NATIVE+"/exchange")&&exchangeRequest==null;
                if(firstExchange){exchangeRequest=body.clone();exchangeStage="DISPATCHED";}
                if(path.equals(NATIVE+"/session/probe")&&probeRequest==null)probeRequest=body.clone();
                if(path.equals(NATIVE+"/session/revoke")&&loseRevocationBefore[0]){
                    loseRevocationBefore[0]=false;
                    throw new IOException("Synthetic connection lost before revoke");
                }
                if(path.equals(NATIVE+"/session/revoke-confirm")){
                    JSONObject receipt=new JSONObject(new String(body,StandardCharsets.UTF_8));
                    assertFalse("Recovery must never retransmit the bearer handle",receipt.has("handle"));
                    assertEquals(2,receipt.length());
                    assertTrue(receipt.getString("sessionHash").matches("[0-9a-f]{64}"));
                    assertTrue(receipt.has("proof"));
                    if(loseConfirmBefore[0]){
                        loseConfirmBefore[0]=false;
                        throw new IOException("Synthetic connection still unavailable");
                    }
                }
                Reply reply=wire(path,body);
                if(path.equals(NATIVE+"/session/revoke")&&reply.status==200&&loseRevocationAck[0]){
                    loseRevocationAck[0]=false;
                    Arrays.fill(reply.body,(byte)0);
                    throw new IOException("Synthetic committed logout ACK lost");
                }
                if(path.equals(NATIVE+"/session/revoke-confirm")&&reply.status==200){
                    if(loseConfirmAck[0]){
                        loseConfirmAck[0]=false;Arrays.fill(reply.body,(byte)0);
                        throw new IOException("Synthetic recovery ACK lost after commit");
                    }
                    if(invalidateConfirmGeneration[0]){
                        invalidateConfirmGeneration[0]=false;
                        AxeNativeSessionVault.clear(context);
                    }
                }
                if(path.equals(NATIVE+"/exchange")&&reply.status==200&&clearDuringExchange[0]){
                    clearDuringExchange[0]=false;
                    AxeNativeSessionVault.clear(context);
                }
                if(firstExchange)noteExchangeReply(reply);
                if(path.equals(NATIVE+"/session/rotate")&&reply.status==200&&loseRotationAck[0]){
                    loseRotationAck[0]=false;
                    Arrays.fill(reply.body,(byte)0);
                    throw new IOException("Synthetic committed rotation ACK lost");
                }
                if(reply.status!=200)throw new IOException("Native operation rejected");
                if(path.equals(NATIVE+"/session/challenge")){
                    // An overlapping issuance must not displace the nonce just
                    // returned to the device. The real next probe must succeed.
                    Reply duplicate=wire(path,body);
                    try{denied(duplicate);}finally{Arrays.fill(duplicate.body,(byte)0);}
                }
                return reply.body;
            });
            try(AxeNativePkceAttempt attempt=AxeNativePkceAttempt.create(transport.registration(),SystemClock.elapsedRealtime())){
                JSONObject grant=ok("/fixture/authorize",obj("deviceId",device).put("codeChallenge",attempt.challenge()).put("state",attempt.state()));
                assertTrue("Grant contract mismatch",grant.getBoolean("labOnly")&&ISSUER.equals(grant.getString("issuer"))&&attempt.state().equals(grant.getString("state")));
                String callback=REDIRECT+"?code="+grant.getString("code")+"&state="+grant.getString("state")+
                    "&iss="+URLEncoder.encode(ISSUER,"UTF-8");
                try{
                    AxeNativeBoundSession.complete(context,attempt,callback,SystemClock.elapsedRealtime(),device,user,org,team,transport);
                }catch(Exception|LinkageError failure){
                    throw new AssertionError("AXE_E2E_DIAG stage="+exchangeStage+" http="+exchangeStatus+
                        " expiry="+expiryClass+" vault="+(AxeNativeSessionVault.hasEncryptedData(context)?"PRESENT":"EMPTY")+
                        " exception="+exceptionKind(failure));
                }
                fails(()->AxeNativeBoundSession.complete(context,attempt,callback,SystemClock.elapsedRealtime(),device,user,org,team,transport));
            }
            assertNotNull(exchangeRequest);denied(wire(NATIVE+"/exchange",exchangeRequest));
            assertTrue(AxeNativeBoundSession.probe(context,device,user,org,team,transport));
            assertNotNull(probeRequest);denied(wire(NATIVE+"/session/probe",probeRequest));
            byte[] retired=AxeNativeSessionVault.readTrustedNativeOnly(context);
            try{
                AxeNativeBoundSession.rotate(context,device,user,org,team,transport);
                denied(post(NATIVE+"/session/challenge",obj("handle",new String(retired,StandardCharsets.US_ASCII)).put("publicKeySpki",spki)));
            }finally{Arrays.fill(retired,(byte)0);}
            assertTrue(AxeNativeBoundSession.probe(context,device,user,org,team,transport));
            // Race recovery: the server commits the rotation but the ACK is
            // lost in the native transport. The retired Keystore-bound handle
            // must close its entire family, without storing either handle.
            loseRotationAck[0]=true;
            loseRevocationBefore[0]=true;
            fails(()->AxeNativeBoundSession.rotate(context,device,user,org,team,transport));
            assertFalse(loseRotationAck[0]);assertFalse(loseRevocationBefore[0]);
            assertFalse(AxeNativeSessionVault.hasEncryptedData(context));
            assertEquals(1,ok("/fixture/evidence",new JSONObject()).getInt("activeSessions"));
            // Two independent connectivity failures: before dispatch and
            // after Central commits. Offline recovery must remain destructive
            // and retryable without recreating a bearer credential.
            loseConfirmBefore[0]=true;
            fails(()->AxeNativeBoundSession.retryPendingLogout(context,transport));
            assertFalse(loseConfirmBefore[0]);
            assertEquals(1,ok("/fixture/evidence",new JSONObject()).getInt("activeSessions"));
            try(AxeNativePkceAttempt attempt=AxeNativePkceAttempt.create(transport.registration(),SystemClock.elapsedRealtime())){
                try{
                    AxeNativeBoundSession.complete(context,attempt,REDIRECT,SystemClock.elapsedRealtime(),device,user,org,team,transport);
                    fail("Pending logout must block new native authorization");
                }catch(IllegalStateException expected){assertEquals("Confirmação de saída pendente.",expected.getMessage());}
            }
            loseConfirmAck[0]=true;
            fails(()->AxeNativeBoundSession.retryPendingLogout(context,transport));
            assertFalse(loseConfirmAck[0]);
            assertEquals(0,ok("/fixture/evidence",new JSONObject()).getInt("activeSessions"));
            assertFalse(AxeNativeSessionVault.hasEncryptedData(context));
            assertTrue(AxeNativeBoundSession.retryPendingLogout(context,transport));
            assertFalse(AxeNativeBoundSession.retryPendingLogout(context,transport));
            assertEquals(0,ok("/fixture/evidence",new JSONObject()).getInt("activeSessions"));
            // A local cancellation races the real HTTP 200 from Central.
            // Also exercise a network loss before the compensating revocation.
            for(boolean disconnected:new boolean[]{false,true}){
                clearDuringExchange[0]=true;
                loseConfirmBefore[0]=disconnected;
                try(AxeNativePkceAttempt attempt=AxeNativePkceAttempt.create(transport.registration(),SystemClock.elapsedRealtime())){
                    JSONObject grant=ok("/fixture/authorize",obj("deviceId",device).put("codeChallenge",attempt.challenge()).put("state",attempt.state()));
                    String callback=REDIRECT+"?code="+grant.getString("code")+"&state="+attempt.state()+
                        "&iss="+URLEncoder.encode(ISSUER,"UTF-8");
                    fails(()->AxeNativeBoundSession.complete(context,attempt,callback,SystemClock.elapsedRealtime(),device,user,org,team,transport));
                    assertFalse(clearDuringExchange[0]);
                    assertFalse(loseConfirmBefore[0]);
                    assertFalse(AxeNativeSessionVault.hasEncryptedData(context));
                    assertEquals(disconnected?1:0,ok("/fixture/evidence",new JSONObject()).getInt("activeSessions"));
                    if(disconnected){
                        try{
                            AxeNativeBoundSession.complete(context,attempt,callback,SystemClock.elapsedRealtime(),device,user,org,team,transport);
                            fail("Pending cleanup must block login");
                        }catch(IllegalStateException blocked){assertEquals("Confirmação de saída pendente.",blocked.getMessage());}
                        assertTrue(AxeNativeBoundSession.retryPendingLogout(context,transport));
                    }
                    assertFalse(AxeNativeBoundSession.retryPendingLogout(context,transport));
                    assertEquals(0,ok("/fixture/evidence",new JSONObject()).getInt("activeSessions"));
                    fails(()->AxeNativeBoundSession.complete(context,attempt,callback,SystemClock.elapsedRealtime(),device,user,org,team,transport));
                }
            }
            // Fresh PKCE after recovery, then explicit logout even after RBAC
            // withdrawal. Reauthorize only after restoring current scope.
            for(int phase=0;phase<2;phase++){
                try(AxeNativePkceAttempt attempt=AxeNativePkceAttempt.create(transport.registration(),SystemClock.elapsedRealtime())){
                    JSONObject grant=ok("/fixture/authorize",obj("deviceId",device).put("codeChallenge",attempt.challenge()).put("state",attempt.state()));
                    String callback=REDIRECT+"?code="+grant.getString("code")+"&state="+attempt.state()+
                        "&iss="+URLEncoder.encode(ISSUER,"UTF-8");
                    AxeNativeBoundSession.complete(context,attempt,callback,SystemClock.elapsedRealtime(),device,user,org,team,transport);
                }
                if(phase==0){
                    ok("/fixture/team-active",obj("active",false));
                    loseRevocationAck[0]=true;
                    fails(()->AxeNativeBoundSession.logout(context,device,user,org,team,transport));
                    assertFalse(loseRevocationAck[0]);
                    assertFalse(AxeNativeSessionVault.hasEncryptedData(context));
                    assertEquals(0,ok("/fixture/evidence",new JSONObject()).getInt("activeSessions"));
                    // Independent local clear during an actual successful
                    // server response invalidates that generation's ACK.
                    invalidateConfirmGeneration[0]=true;
                    assertFalse(AxeNativeBoundSession.retryPendingLogout(context,transport));
                    assertFalse(invalidateConfirmGeneration[0]);
                    assertFalse(AxeNativeBoundSession.retryPendingLogout(context,transport));
                    assertFalse(AxeNativeSessionVault.hasEncryptedData(context));
                    ok("/fixture/team-active",obj("active",true));
                }
            }
            assertTrue(AxeNativeBoundSession.probe(context,device,user,org,team,transport));
            // Real scope withdrawal blocks both nonce issuance and known GPS
            // retries; restoration requires a fresh server nonce.
            ok("/fixture/team-active",obj("active",false));
            fails(()->AxeNativeBoundSession.probe(context,device,user,org,team,transport));
            ok("/fixture/team-active",obj("active",true));
            assertTrue(AxeNativeBoundSession.probe(context,device,user,org,team,transport));
            // On this clean emulator persist ONLY a synthetic capture in the
            // instrumentation's private file. A committed ACK is lost on the
            // real TCP path, then the same UUID/time is read back and retried.
            java.time.Instant gpsSecond=java.time.Instant.now().truncatedTo(java.time.temporal.ChronoUnit.SECONDS).minusSeconds(1);
            JSONObject capture=obj("captureId",UUID.randomUUID().toString()).put("capturedAt",gpsSecond.plusMillis(321).toString());
            File queue=new File(context.getCacheDir(),"axe-ci-synthetic-gps.json");
            try{
                try(FileOutputStream file=new FileOutputStream(queue)){file.write(capture.toString().getBytes(StandardCharsets.UTF_8));}
                JSONObject dropping=new JSONObject(capture.toString()).put("dropAck",true);
                boolean lost=false;try{post("/fixture/gps",dropping);}catch(IOException expected){lost=true;}
                assertTrue("Real committed acknowledgement must be lost",lost);
                JSONObject evidence=ok("/fixture/evidence",new JSONObject());
                assertEquals(1,evidence.getInt("gpsRows"));assertEquals(1,evidence.getInt("gpsAudits"));
                JSONObject retry;try(FileInputStream file=new FileInputStream(queue)){
                    ByteArrayOutputStream bytes=new ByteArrayOutputStream();byte[] chunk=new byte[512];int n;
                    while((n=file.read(chunk))!=-1){bytes.write(chunk,0,n);assertTrue(bytes.size()<=LIMIT);}
                    retry=new JSONObject(bytes.toString("UTF-8"));
                }
                JSONObject replayAck=ok("/fixture/gps",retry);
                assertTrue(replayAck.getBoolean("accepted"));
                assertEquals(capture.getString("captureId"),replayAck.getString("captureId"));
                assertEquals(409,post("/fixture/gps",new JSONObject(retry.toString()).put("conflict",true)).status);
                denied(post("/fixture/gps",new JSONObject(retry.toString()).put("foreignTenant",true)));
                ok("/fixture/team-active",obj("active",false));denied(post("/fixture/gps",retry));
                ok("/fixture/team-active",obj("active",true));
                assertTrue(ok("/fixture/gps",retry).getBoolean("accepted"));
                // A newer sample, then a late sample in the same second.
                for(int offsetMs:new int[]{322,320}){
                    String sampleId=UUID.randomUUID().toString();
                    JSONObject sample=obj("captureId",sampleId).put("capturedAt",gpsSecond.plusMillis(offsetMs).toString());
                    JSONObject sampleAck=ok("/fixture/gps",sample);
                    assertTrue(sampleAck.getBoolean("accepted"));
                    assertEquals(sampleId,sampleAck.getString("captureId"));
                }
                assertTrue(ok("/fixture/logout",new JSONObject()).getBoolean("ok"));
                denied(post("/fixture/gps",retry));
            }finally{assertTrue(!queue.exists()||queue.delete());}
            // Compete device revocation against a genuine native rotation.
            // Regardless of the winner, no old or successor may remain live.
            ExecutorService pool=Executors.newFixedThreadPool(2);
            CountDownLatch go=new CountDownLatch(1);
            try{
                Future<?> rotate=pool.submit(()->{go.await();try{
                    AxeNativeBoundSession.rotate(context,device,user,org,team,transport);
                }catch(IllegalStateException expected){}return null;});
                Future<JSONObject> revoke=pool.submit(()->{go.await();return ok("/fixture/revoke",obj("deviceId",device));});
                go.countDown();assertTrue(revoke.get(20,TimeUnit.SECONDS).getBoolean("revoked"));rotate.get(20,TimeUnit.SECONDS);
            }finally{pool.shutdownNow();}
            fails(()->AxeNativeBoundSession.probe(context,device,user,org,team,transport));
            JSONObject counts=ok("/fixture/evidence",new JSONObject());
            assertEquals(3,counts.getInt("gpsRows"));assertEquals(3,counts.getInt("gpsAudits"));
            assertEquals(1,counts.getInt("approvedDevices"));
            assertTrue(counts.getInt("sessions")>=2);assertEquals(0,counts.getInt("activeSessions"));
        }finally{
            if(exchangeRequest!=null)Arrays.fill(exchangeRequest,(byte)0);
            if(probeRequest!=null)Arrays.fill(probeRequest,(byte)0);
            AxeNativeSessionVault.clear(context);
            KeyStore ks=KeyStore.getInstance("AndroidKeyStore");ks.load(null);
            ks.deleteEntry("axe_despacho_device_signing_v1");
            capability="";
        }
    }
}
