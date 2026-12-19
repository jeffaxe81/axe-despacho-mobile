package com.axesistemas.axedespacho;

import android.content.Context;
import android.content.pm.ApplicationInfo;
import java.nio.ByteBuffer;
import java.nio.charset.CodingErrorAction;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import org.json.JSONObject;
import org.json.JSONTokener;

/**
 * Native-only lab HTTP contract adapter. The injected Wire must be supplied
 * by a trusted isolated test harness; no real network or WebView binding is
 * installed by the APK. An audited authenticated transport is still required.
 */
final class AxeNativeLabTransport implements AxeNativeBoundSession.Transport,AxeNativeBoundSession.RotationTransport,AxeNativeBoundSession.RevocationRecoveryTransport {
    interface Wire { byte[] post(String exactPath,byte[] json) throws Exception; }
    private static final String PREFIX="/api/mobile-homologation";
    private static final int LIMIT=16*1024;
    private static final long SESSION_TTL_MS=15*60*1000L;
    private static final long NONCE_TTL_MS=60*1000L;
    static final AxeNativePkceAttempt.Registration LAB=new AxeNativePkceAttempt.Registration(
        "axe-despacho-android","https://identity.axe.example","https://app.axe.example/mobile/oauth/callback");
    @Override public AxeNativePkceAttempt.Registration registration(){return LAB;}
    private final Wire wire;
    AxeNativeLabTransport(Context context,Wire wire) {
        if((context.getApplicationInfo().flags&ApplicationInfo.FLAG_DEBUGGABLE)==0||wire==null)
            throw invalid();
        this.wire=wire;
    }
    private static IllegalStateException invalid(){return new IllegalStateException("Contrato de transporte de laboratório inválido.");}
    private static String canonicalToken(String value) {
        if(value==null||!value.matches("[A-Za-z0-9_-]{43}")||
           !AxeNativeDeviceProof.b64(java.util.Base64.getUrlDecoder().decode(value)).equals(value))
            throw invalid();
        return value;
    }
    private static String token(byte[] value) {
        if(value==null||value.length!=43)throw invalid();
        return canonicalToken(new String(value,StandardCharsets.US_ASCII));
    }
    private static JSONObject proof(AxeNativeDeviceKey.Proof proof) throws Exception {
        if(proof==null||proof.publicKeySpki==null||proof.signature==null||
           !proof.publicKeySpki.matches("[A-Za-z0-9_-]{1,160}")||
           !proof.signature.matches("[A-Za-z0-9_-]{1,112}"))throw invalid();
        return new JSONObject().put("publicKeySpki",proof.publicKeySpki).put("signature",proof.signature);
    }
    private JSONObject post(String path,JSONObject request,String... expected) throws Exception {
        byte[] body=request.toString().getBytes(StandardCharsets.UTF_8),response=null;
        try {
            if(body.length>LIMIT)throw invalid();
            // Fixed per-operation paths only. The caller never supplies a URL,
            // cookies, origin headers, redirects or fallback network policy.
            response=wire.post(PREFIX+path,body);
            if(response==null||response.length==0||response.length>LIMIT)throw invalid();
            String json=StandardCharsets.UTF_8.newDecoder()
                .onMalformedInput(CodingErrorAction.REPORT).onUnmappableCharacter(CodingErrorAction.REPORT)
                .decode(ByteBuffer.wrap(response)).toString();
            JSONTokener parser=new JSONTokener(json);
            Object value=parser.nextValue();
            if(!(value instanceof JSONObject)||parser.nextClean()!=0)throw invalid();
            JSONObject out=(JSONObject)value;
            if(out.length()!=expected.length)throw invalid();
            for(String key:expected)if(!out.has(key)||out.isNull(key))throw invalid();
            return out;
        } catch(Exception failure){throw invalid();}
        finally {Arrays.fill(body,(byte)0);if(response!=null)Arrays.fill(response,(byte)0);}
    }
    private static String string(JSONObject data,String key) throws Exception {
        Object value=data.get(key);if(!(value instanceof String))throw invalid();return (String)value;
    }
    private static void expiration(JSONObject data,long maxTtlMs) throws Exception {
        Object value=data.get("expiresAtMs");
        if(!(value instanceof Integer||value instanceof Long))throw invalid();
        long expires=((Number)value).longValue();
        long now=System.currentTimeMillis();
        // Reject expired or implausibly long server responses before any
        // credential/nonce enters the native session adapter. Fail closed on
        // an inaccurate device clock; this does not enable operational login.
        if(now<=0||expires<=now||expires>9007199254740991L||expires-now>maxTtlMs)throw invalid();
    }
    private static byte[] handle(JSONObject out) throws Exception {
        expiration(out,SESSION_TTL_MS);return canonicalToken(string(out,"handle")).getBytes(StandardCharsets.US_ASCII);
    }
    @Override public byte[] exchange(String code,byte[] verifier,AxeNativeDeviceKey.Proof keyProof) throws Exception {
        AxeNativeDeviceProof.challenge(verifier);
        return handle(post("/exchange",new JSONObject().put("code",canonicalToken(code))
            .put("codeVerifier",new String(verifier,StandardCharsets.US_ASCII))
            .put("clientId",LAB.clientId)
            .put("redirectUri",LAB.redirect)
            .put("proof",proof(keyProof)),"handle","expiresAtMs"));
    }
    @Override public String challenge(byte[] handle,String publicKeySpki) throws Exception {
        if(publicKeySpki==null||!publicKeySpki.matches("[A-Za-z0-9_-]{1,160}"))throw invalid();
        JSONObject out=post("/session/challenge",new JSONObject().put("handle",token(handle))
            .put("publicKeySpki",publicKeySpki),"nonce","expiresAtMs");
        expiration(out,NONCE_TTL_MS);return canonicalToken(string(out,"nonce"));
    }
    @Override public boolean probe(byte[] handle,String nonce,AxeNativeDeviceKey.Proof keyProof) throws Exception {
        JSONObject out=post("/session/probe",new JSONObject().put("handle",token(handle))
            .put("nonce",canonicalToken(nonce)).put("proof",proof(keyProof)),"authorized","labOnly");
        if(!Boolean.TRUE.equals(out.get("authorized"))||!Boolean.TRUE.equals(out.get("labOnly")))throw invalid();
        return true;
    }
    @Override public byte[] rotate(byte[] handle,AxeNativeDeviceKey.Proof keyProof) throws Exception {
        return handle(post("/session/rotate",new JSONObject().put("handle",token(handle))
            .put("proof",proof(keyProof)),"handle","expiresAtMs"));
    }

    @Override public boolean revoke(byte[] handle,AxeNativeDeviceKey.Proof keyProof) throws Exception {
        JSONObject out=post("/session/revoke",new JSONObject().put("handle",token(handle))
            .put("proof",proof(keyProof)),"revoked","labOnly");
        if(!Boolean.TRUE.equals(out.get("revoked"))||!Boolean.TRUE.equals(out.get("labOnly")))throw invalid();
        return true;
    }

    @Override public boolean confirmRevocation(String sessionHash,AxeNativeDeviceKey.Proof keyProof) throws Exception {
        if(sessionHash==null||!sessionHash.matches("[0-9a-f]{64}"))throw invalid();
        JSONObject out=post("/session/revoke-confirm",new JSONObject().put("sessionHash",sessionHash)
            .put("proof",proof(keyProof)),"revoked","labOnly");
        if(!Boolean.TRUE.equals(out.get("revoked"))||!Boolean.TRUE.equals(out.get("labOnly")))throw invalid();
        return true;
    }

    /** Synthetic wire contract regression, executed by existing emulator selftest.
     * No socket, persisted key, real grant or WebView interaction. */
    static boolean runDebugSelfTest(Context context) {
        try {
            String a="AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA";
            String q="QQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQ";
            byte[] handle=a.getBytes(StandardCharsets.US_ASCII);
            AxeNativeDeviceKey.Proof p=new AxeNativeDeviceKey.Proof(a,"ABCD","EFGH");
            int[] calls={0};
            AxeNativeLabTransport transport=new AxeNativeLabTransport(context,(path,body)->{
                calls[0]++;
                JSONObject input=new JSONObject(new String(body,StandardCharsets.UTF_8));
                JSONObject output=new JSONObject();
                if(path.equals(PREFIX+"/exchange")){
                    if(input.length()!=5||!a.equals(input.getString("code"))||
                      !input.getJSONObject("proof").getString("signature").equals("EFGH"))throw invalid();
                    output.put("handle",a).put("expiresAtMs",System.currentTimeMillis()+30_000L);
                }else if(path.equals(PREFIX+"/session/challenge")){
                    if(input.length()!=2||!a.equals(input.getString("handle")))throw invalid();
                    output.put("nonce",q).put("expiresAtMs",System.currentTimeMillis()+30_000L);
                }else if(path.equals(PREFIX+"/session/probe")){
                    if(input.length()!=3||!q.equals(input.getString("nonce")))throw invalid();
                    output.put("authorized",true).put("labOnly",true);
                }else if(path.equals(PREFIX+"/session/rotate")){
                    if(input.length()!=2||!a.equals(input.getString("handle")))throw invalid();
                    output.put("handle",q).put("expiresAtMs",System.currentTimeMillis()+30_000L);
                }else throw invalid();
                return output.toString().getBytes(StandardCharsets.UTF_8);
            });
            byte[] exchanged=transport.exchange(a,handle,p);
            String nonce=transport.challenge(handle,"ABCD");
            boolean probe=transport.probe(handle,nonce,p);
            byte[] rotated=transport.rotate(handle,p);
            boolean success=Arrays.equals(exchanged,handle)&&q.equals(nonce)&&probe&&
                q.equals(new String(rotated,StandardCharsets.US_ASCII))&&calls[0]==4;
            Arrays.fill(exchanged,(byte)0);Arrays.fill(rotated,(byte)0);
            AxeNativeLabTransport bad=new AxeNativeLabTransport(context,(path,body)->
                "{\"authorized\":true,\"labOnly\":false}".getBytes(StandardCharsets.UTF_8));
            boolean denied=false;
            try{bad.probe(handle,q,p);}catch(IllegalStateException expected){denied=true;}
            // Reject malformed or ambiguous response shapes and verify that raw
            // buffers are cleared on both successful and rejected responses.
            String[] invalidResponses={
                "{\"authorized\":\"true\",\"labOnly\":true}",
                "{\"authorized\":true,\"labOnly\":true,\"extra\":1}",
                "{\"authorized\":true,\"labOnly\":true} trailing"
            };
            for(String invalidResponse:invalidResponses){
                byte[] raw=invalidResponse.getBytes(StandardCharsets.UTF_8);
                AxeNativeLabTransport malformed=new AxeNativeLabTransport(context,(path,body)->raw);
                boolean rejected=false;
                try{malformed.probe(handle,q,p);}catch(IllegalStateException expected){rejected=true;}
                for(byte b:raw)if(b!=0)rejected=false;
                denied &= rejected;
            }
            // Reject an expired or oversized validity window on each native
            // credential operation, not merely malformed JSON.
            for(long delta:new long[]{-1_000L,16*60*1000L}){
                AxeNativeLabTransport invalidExpiry=new AxeNativeLabTransport(context,(path,body)->
                    new JSONObject().put("handle",a).put("expiresAtMs",System.currentTimeMillis()+delta)
                        .toString().getBytes(StandardCharsets.UTF_8));
                boolean exchangeDenied=false,rotateDenied=false;
                try{invalidExpiry.exchange(a,handle,p);}catch(IllegalStateException expected){exchangeDenied=true;}
                try{invalidExpiry.rotate(handle,p);}catch(IllegalStateException expected){rotateDenied=true;}
                denied &= exchangeDenied && rotateDenied;
            }
            for(long delta:new long[]{-1_000L,120_000L}){
                AxeNativeLabTransport invalidExpiry=new AxeNativeLabTransport(context,(path,body)->
                    new JSONObject().put("nonce",q).put("expiresAtMs",System.currentTimeMillis()+delta)
                        .toString().getBytes(StandardCharsets.UTF_8));
                boolean nonceDenied=false;
                try{invalidExpiry.challenge(handle,"ABCD");}catch(IllegalStateException expected){nonceDenied=true;}
                denied &= nonceDenied;
            }
            Arrays.fill(handle,(byte)0);
            return success&&denied;
        }catch(Exception ignored){return false;}
    }
}
