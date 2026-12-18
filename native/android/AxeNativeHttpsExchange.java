package com.axesistemas.axedespacho;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.CookieHandler;
import java.net.URL;
import java.net.Proxy;
import java.nio.charset.StandardCharsets;
import java.util.Base64;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import javax.net.ssl.HttpsURLConnection;

/** Native-only candidate. No PluginMethod, WebView bridge or operational caller.
 * The compiled policy remains disabled until endpoints and identity flow are approved.
 */
final class AxeNativeHttpsExchange {
    static final String PATH="/api/mobile/v1/exchange";
    static final String MEDIA="application/json; charset=utf-8";
    static final int MAX_BYTES=4096;
    private static final Pattern RESPONSE=Pattern.compile("\\{\"handle\":\"([A-Za-z0-9_-]{43})\",\"expiresAtMs\":([1-9][0-9]{0,15})\\}");
    private AxeNativeHttpsExchange(){}
    static final class Session {
        final String handle;
        final long expiresAtMs;
        Session(String handle,long expiresAtMs){this.handle=handle;this.expiresAtMs=expiresAtMs;}
    }
    private static IllegalStateException denied(){return new IllegalStateException("Troca HTTPS móvel não confirmada.");}
    private static boolean token(String value){
        if(value==null||!value.matches("[A-Za-z0-9_-]{43}"))return false;
        try {
            byte[] bytes=Base64.getUrlDecoder().decode(value);
            return bytes.length==32&&Base64.getUrlEncoder().withoutPadding().encodeToString(bytes).equals(value);
        } catch(IllegalArgumentException failure){return false;}
    }
    static byte[] request(String code,String verifier,String client,String redirect,String nonce,String signature,String issuer){
        if(!AxeNativeCallbackGuard.isCanonicalConfiguration(issuer,redirect)||
            !token(code)||!token(nonce)||verifier==null||!verifier.matches("[A-Za-z0-9._~-]{43,128}")||
            client==null||!client.matches("[A-Za-z0-9._-]{1,100}")||
            signature==null||!signature.matches("[A-Za-z0-9_-]{1,128}"))throw denied();
        // Each value has been restricted to ASCII safe for JSON string literals.
        String json="{\"code\":\""+code+"\",\"codeVerifier\":\""+verifier+"\",\"clientId\":\""+client+
            "\",\"redirectUri\":\""+redirect+"\",\"nonce\":\""+nonce+"\",\"signature\":\""+signature+"\"}";
        byte[] body=json.getBytes(StandardCharsets.US_ASCII);
        if(body.length>MAX_BYTES)throw denied();
        return body;
    }
    static Session response(byte[] body,long started,long received){
        if(body==null||body.length==0||body.length>MAX_BYTES||started<=0||received<started||
            received-started>30_000L)throw denied();
        Matcher match=RESPONSE.matcher(new String(body,StandardCharsets.US_ASCII));
        if(!match.matches()||!token(match.group(1)))throw denied();
        long expires=Long.parseLong(match.group(2));
        if(expires<=received||expires-started>900_000L+30_000L)throw denied();
        return new Session(match.group(1),expires);
    }
    /** Testable request/response boundary; never opens a network connection. */
    static Session exchangeConnection(HttpsURLConnection connection,byte[] body,long started) throws Exception {
        final long elapsedStart=System.nanoTime();
        try {
            if(body==null||body.length==0||body.length>MAX_BYTES)throw denied();
            connection.setInstanceFollowRedirects(false);
            connection.setUseCaches(false);
            connection.setConnectTimeout(10_000);
            connection.setReadTimeout(10_000);
            connection.setRequestMethod("POST");
            connection.setRequestProperty("Content-Type",MEDIA);
            connection.setRequestProperty("Accept",MEDIA);
            connection.setRequestProperty("Cache-Control","no-store");
            connection.setDoOutput(true);
            connection.setFixedLengthStreamingMode(body.length);
            try(OutputStream out=connection.getOutputStream()){out.write(body);}
            if(connection.getResponseCode()!=200||!MEDIA.equals(connection.getContentType())||
                !"no-store".equals(connection.getHeaderField("Cache-Control"))||
                connection.getHeaderField("Content-Encoding")!=null)throw denied();
            long declaredLength=connection.getContentLengthLong();
            if(declaredLength < -1L || declaredLength==0L || declaredLength>MAX_BYTES)throw denied();
            ByteArrayOutputStream out=new ByteArrayOutputStream();
            try(InputStream in=connection.getInputStream()){
                byte[] buffer=new byte[1024];
                int n;
                while((n=in.read(buffer))!=-1){
                    if(out.size()+n>MAX_BYTES||System.nanoTime()-elapsedStart>30_000_000_000L)throw denied();
                    if(declaredLength>=0L&&out.size()+n>declaredLength)throw denied();
                    out.write(buffer,0,n);
                }
            }
            if(System.nanoTime()-elapsedStart>30_000_000_000L||
                (declaredLength>=0L&&out.size()!=declaredLength))throw denied();
            return response(out.toByteArray(),started,System.currentTimeMillis());
        } catch(Exception ignored){throw denied();}
        finally{connection.disconnect();}
    }
    /** Future native caller only; fixed compiled origin, platform TLS validation,
     * no redirect or application retry. Refuse global cookie integration.
     */
    static Session exchange(String code,String verifier,String nonce,String signature) throws Exception {
        if(!AxeNativeAuthPolicy.isOperationalLoginReady()||CookieHandler.getDefault()!=null)throw denied();
        String issuer=AxeNativeAuthPolicy.REGISTERED_ISSUER;
        byte[] body=request(code,verifier,AxeNativeAuthPolicy.REGISTERED_CLIENT_ID,
            AxeNativeAuthPolicy.VERIFIED_APP_LINK,nonce,signature,issuer);
        try {
            HttpsURLConnection connection=(HttpsURLConnection)new URL(issuer+PATH).openConnection(Proxy.NO_PROXY);
            return exchangeConnection(connection,body,System.currentTimeMillis());
        } finally {java.util.Arrays.fill(body,(byte)0);}
    }
    /** Native authorization grant boundary; no caller-supplied endpoint or raw verifier.
     * Always burn the grant, including when the operational policy denies the attempt.
     */
    static Session exchangeGrant(AxeNativeAuthorizationAttempt.Grant grant,
        AxeNativeAuthorizationAttempt.Proof proof,AxeNativeAuthorizationAttempt.Signer signer,
        long now,long elapsed)throws Exception{
        byte[] body=null;
        try{
            if(grant==null||!AxeNativeAuthPolicy.isOperationalLoginReady()||CookieHandler.getDefault()!=null)throw denied();
            String issuer=AxeNativeAuthPolicy.REGISTERED_ISSUER;
            if(!grant.matchesConfiguration(AxeNativeAuthPolicy.VERIFIED_APP_LINK,issuer))throw denied();
            body=grant.exchangeBody(proof,signer,AxeNativeAuthPolicy.REGISTERED_CLIENT_ID,now,elapsed);
            HttpsURLConnection connection=(HttpsURLConnection)new URL(issuer+PATH).openConnection(Proxy.NO_PROXY);
            return exchangeConnection(connection,body,System.currentTimeMillis());
        }finally{
            if(grant!=null)grant.clear();
            if(body!=null)java.util.Arrays.fill(body,(byte)0);
        }
    }
}
