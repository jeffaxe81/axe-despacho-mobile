package com.axesistemas.axedespacho;

import java.io.*;
import java.net.URL;
import java.net.Proxy;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.security.KeyStore;
import java.security.MessageDigest;
import java.security.cert.CertificateFactory;
import java.util.Base64;
import javax.net.ssl.*;

/** CI-only snapshot client. No APK source-set or WebView integration. */
final class AxeNativeSnapshotLabClient {
    static final String PATH="/api/mobile/v1/field-snapshot";
    static final int MAX_BYTES=262144;
    public static void main(String[] args)throws Exception{
        if(args.length!=2)throw new IllegalArgumentException("Lab arguments");
        URL endpoint=new URL(args[0]);
        if(!"https".equals(endpoint.getProtocol())||!"127.0.0.1".equals(endpoint.getHost())||
            endpoint.getPort()<=0||!PATH.equals(endpoint.getFile())||
            endpoint.getUserInfo()!=null||endpoint.getRef()!=null)throw new IllegalArgumentException("Loopback only");
        byte[] raw=System.in.readNBytes(44),reply=null;
        HttpsURLConnection connection=null;
        try{
            String handle=new String(raw,StandardCharsets.US_ASCII);
            if(raw.length!=43||!handle.matches("[A-Za-z0-9_-]{43}")||
                !Base64.getUrlEncoder().withoutPadding().encodeToString(Base64.getUrlDecoder().decode(handle)).equals(handle))
                throw new IllegalArgumentException("Invalid lab session");
            KeyStore trust=KeyStore.getInstance(KeyStore.getDefaultType());trust.load(null,null);
            try(InputStream in=Files.newInputStream(Path.of(args[1]))){
                trust.setCertificateEntry("ci",CertificateFactory.getInstance("X.509").generateCertificate(in));
            }
            TrustManagerFactory tm=TrustManagerFactory.getInstance(TrustManagerFactory.getDefaultAlgorithm());
            tm.init(trust);SSLContext tls=SSLContext.getInstance("TLS");tls.init(null,tm.getTrustManagers(),null);
            connection=(HttpsURLConnection)endpoint.openConnection(Proxy.NO_PROXY);
            connection.setSSLSocketFactory(tls.getSocketFactory());
            connection.setInstanceFollowRedirects(false);connection.setUseCaches(false);
            connection.setConnectTimeout(10000);connection.setReadTimeout(10000);
            connection.setRequestMethod("GET");
            connection.setRequestProperty("Authorization","Bearer "+handle);
            connection.setRequestProperty("Accept",AxeNativeHttpsExchange.MEDIA);
            connection.setRequestProperty("Cache-Control","no-store");
            if(connection.getResponseCode()!=200||!AxeNativeHttpsExchange.MEDIA.equals(connection.getContentType())||
                !"no-store".equals(connection.getHeaderField("Cache-Control"))||
                connection.getHeaderField("Content-Encoding")!=null)throw new IOException("Snapshot denied");
            long length=connection.getContentLengthLong();
            if(length<=0||length>MAX_BYTES)throw new IOException("Snapshot length invalid");
            try(InputStream in=connection.getInputStream()){
                reply=in.readNBytes((int)length+1);
                if(reply.length!=length)throw new IOException("Snapshot incomplete");
            }
            // Digest only: parent compares exact bytes with authorized database snapshot.
            byte[] hash=MessageDigest.getInstance("SHA-256").digest(reply);
            StringBuilder hex=new StringBuilder();
            for(byte b:hash)hex.append(String.format(java.util.Locale.ROOT,"%02x",b&255));
            System.out.print(hex);
        }finally{
            if(connection!=null)connection.disconnect();
            java.util.Arrays.fill(raw,(byte)0);
            if(reply!=null)java.util.Arrays.fill(reply,(byte)0);
        }
    }
}
