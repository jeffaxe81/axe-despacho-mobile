package com.axesistemas.axedespacho;

import java.io.InputStream;
import java.io.OutputStream;
import java.net.CookieHandler;
import java.net.Proxy;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.KeyStore;
import java.security.SecureRandom;
import java.security.cert.CertificateFactory;
import java.util.Arrays;
import java.util.Base64;
import javax.net.ssl.HttpsURLConnection;
import javax.net.ssl.SSLContext;
import javax.net.ssl.TrustManagerFactory;

/** CI-only sequenced GPS candidate. Not packaged in the APK, not a bridge,
 * and never called by any foreground service or production route.
 * Handles and pending frames live only in memory; Central owns durable receipts.
 */
final class AxeSequencedGpsLabClient {
    private static final String PATH="/api/mobile/v1/gps";
    private static final String MEDIA="application/json; charset=utf-8";
    private static final byte[] ACK="{\"success\":true}".getBytes(StandardCharsets.US_ASCII);
    private static IllegalStateException denied(){return new IllegalStateException("GPS lab not confirmed");}
    private static boolean canonical(String value){
        if(value==null||!value.matches("[A-Za-z0-9_-]{43}"))return false;
        byte[] raw=Base64.getUrlDecoder().decode(value);
        try{return raw.length==32&&Base64.getUrlEncoder().withoutPadding().encodeToString(raw).equals(value);}
        finally{Arrays.fill(raw,(byte)0);}
    }
    static final class Session implements AutoCloseable {
        private String handle;
        private final long expiry;
        private long sequence;
        private byte[] pending;
        private final SecureRandom random=new SecureRandom();

        Session(String handle,long expiry){
            if(!canonical(handle)||expiry<=0||expiry>9007199254740991L)throw denied();
            this.handle=handle;this.expiry=expiry;
        }
        private void active(long now){
            if(handle==null||now<=0||now>=expiry){close();throw denied();}
        }
        synchronized void stage(double lat,double lon,double accuracy,long captured,long now){
            active(now);
            if(pending!=null||sequence==Integer.MAX_VALUE||captured<=0||captured>now||now-captured>30000L||
                !Double.isFinite(lat)||Math.abs(lat)>90||!Double.isFinite(lon)||Math.abs(lon)>180||
                !Double.isFinite(accuracy)||accuracy<0||accuracy>250)throw denied();
            byte[] raw=new byte[32];
            random.nextBytes(raw);
            try{
                String key=Base64.getUrlEncoder().withoutPadding().encodeToString(raw);
                pending=("{\"latitude\":"+lat+",\"longitude\":"+lon+",\"accuracyMeters\":"+accuracy+
                    ",\"capturedAtMs\":"+captured+",\"sequence\":"+(sequence+1)+",\"idempotencyKey\":\""+key+"\"}")
                    .getBytes(StandardCharsets.US_ASCII);
                sequence++;
            }finally{Arrays.fill(raw,(byte)0);}
        }
        synchronized byte[] pending(long now){
            active(now);
            if(pending==null)throw denied();
            return pending.clone();
        }
        synchronized void acknowledge(byte[] reply,long now){
            active(now);
            if(pending==null||!Arrays.equals(reply,ACK))throw denied();
            clearPending();
        }
        private void clearPending(){if(pending!=null){Arrays.fill(pending,(byte)0);pending=null;}}
        @Override public synchronized void close(){clearPending();handle=null;}

        /** One attempt only. Unconfirmed replies retain the identical staged
         * bytes; the lab harness explicitly requests a retry, never a loop.
         */
        synchronized void sendPending(URL endpoint,SSLContext tls,long now){
            requireLoopback(endpoint);
            if(CookieHandler.getDefault()!=null)throw denied();
            byte[] body=pending(now),reply=null;
            HttpsURLConnection connection=null;
            try{
                connection=(HttpsURLConnection)endpoint.openConnection(Proxy.NO_PROXY);
                connection.setSSLSocketFactory(tls.getSocketFactory());
                connection.setInstanceFollowRedirects(false);
                connection.setUseCaches(false);
                connection.setConnectTimeout(10000);connection.setReadTimeout(10000);
                connection.setRequestMethod("POST");
                connection.setRequestProperty("Authorization","Bearer "+handle);
                connection.setRequestProperty("Content-Type",MEDIA);
                connection.setRequestProperty("Accept",MEDIA);
                connection.setRequestProperty("Cache-Control","no-store");
                connection.setDoOutput(true);
                connection.setFixedLengthStreamingMode(body.length);
                try(OutputStream out=connection.getOutputStream()){out.write(body);}
                if(connection.getResponseCode()!=200||!MEDIA.equals(connection.getContentType())||
                    !"no-store".equals(connection.getHeaderField("Cache-Control"))||
                    connection.getHeaderField("Content-Encoding")!=null||
                    connection.getContentLengthLong()!=ACK.length)throw denied();
                try(InputStream in=connection.getInputStream()){reply=in.readNBytes(ACK.length+1);}
                acknowledge(reply,now);
            }catch(Exception ignored){throw denied();}
            finally{
                if(connection!=null)connection.disconnect();
                Arrays.fill(body,(byte)0);
                if(reply!=null)Arrays.fill(reply,(byte)0);
            }
        }
    }
    private static void requireLoopback(URL endpoint){
        if(endpoint==null||!"https".equals(endpoint.getProtocol())||!"127.0.0.1".equals(endpoint.getHost())||
            endpoint.getPort()<=0||!PATH.equals(endpoint.getFile())||endpoint.getUserInfo()!=null||
            endpoint.getRef()!=null)throw denied();
    }

    /** Synthetic fixture scenario; the first response MUST be lost after the
     * server's transaction, then the test explicitly requests an exact retry.
     * stdin: ephemeral lab handle, synthetic capture time, session expiry.
     */
    public static void main(String[] args)throws Exception{
        if(args.length!=2)throw denied();
        URL endpoint=new URL(args[0]);requireLoopback(endpoint);
        byte[] input=System.in.readNBytes(4097);
        try{
            if(input.length>4096)throw denied();
            String[] fields=new String(input,StandardCharsets.US_ASCII).split("\\n",-1);
            if(fields.length!=3)throw denied();
            long first=Long.parseLong(fields[1]),expiry=Long.parseLong(fields[2]);
            KeyStore trust=KeyStore.getInstance(KeyStore.getDefaultType());trust.load(null,null);
            try(InputStream in=Files.newInputStream(Path.of(args[1]))){
                trust.setCertificateEntry("ci",CertificateFactory.getInstance("X.509").generateCertificate(in));
            }
            TrustManagerFactory tm=TrustManagerFactory.getInstance(TrustManagerFactory.getDefaultAlgorithm());
            tm.init(trust);
            SSLContext tls=SSLContext.getInstance("TLS");tls.init(null,tm.getTrustManagers(),null);
            try(Session session=new Session(fields[0],expiry)){
                fields[0]=null;
                session.stage(0.01,0.02,10,first,first);
                boolean lost=false;
                try{session.sendPending(endpoint,tls,first);}
                catch(IllegalStateException expected){lost=true;}
                if(!lost)throw denied();
                session.sendPending(endpoint,tls,first+1);
                session.stage(0.03,0.04,10,first+20_000,first+20_000);
                session.sendPending(endpoint,tls,first+20_000);
                System.out.print("PASS");
            }
        }finally{Arrays.fill(input,(byte)0);}
    }
}
