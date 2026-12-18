package com.axesistemas.axedespacho;

import java.io.*;
import java.net.URL;
import java.net.Proxy;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.security.KeyStore;
import java.security.cert.CertificateFactory;
import java.util.Base64;
import javax.net.ssl.*;

/** CI-only identity client. No APK source-set or WebView integration. */
final class AxeNativeIdentityLabClient {
    static final String PATH="/api/mobile/v1/field-identity";
    public static void main(String[] args)throws Exception{
        if(args.length!=2)throw new IllegalArgumentException("Lab arguments");
        URL endpoint=new URL(args[0]);
        if(!"https".equals(endpoint.getProtocol())||!"127.0.0.1".equals(endpoint.getHost())||
            endpoint.getPort()<=0||!PATH.equals(endpoint.getFile())||
            endpoint.getUserInfo()!=null||endpoint.getRef()!=null)throw new IllegalArgumentException("Loopback only");
        byte[] raw=System.in.readNBytes(257),reply=null;
        HttpsURLConnection connection=null;
        try{
            if(raw.length>256)throw new IllegalArgumentException("Lab input too large");
            String[] fields=new String(raw,StandardCharsets.US_ASCII).split("\\n",-1);
            if(fields.length!=4||!fields[0].matches("[A-Za-z0-9_-]{43}")||
                !Base64.getUrlEncoder().withoutPadding().encodeToString(Base64.getUrlDecoder().decode(fields[0])).equals(fields[0]))
                throw new IllegalArgumentException("Invalid lab session");
            String handle=fields[0],expected=fields[1];
            long expiry=Long.parseLong(fields[2]),now=Long.parseLong(fields[3]);
            KeyStore trust=KeyStore.getInstance(KeyStore.getDefaultType());trust.load(null,null);
            try(InputStream in=Files.newInputStream(Path.of(args[1]))){
                trust.setCertificateEntry("ci",CertificateFactory.getInstance("X.509").generateCertificate(in));
            }
            TrustManagerFactory tm=TrustManagerFactory.getInstance(TrustManagerFactory.getDefaultAlgorithm());
            tm.init(trust);SSLContext tls=SSLContext.getInstance("TLS");tls.init(null,tm.getTrustManagers(),null);
            connection=(HttpsURLConnection)endpoint.openConnection(Proxy.NO_PROXY);
            connection.setSSLSocketFactory(tls.getSocketFactory());
            reply=AxeNativeFieldTransport.request(connection,AxeNativeFieldTransport.IDENTITY,handle,null);
            AxeNativeFieldTransport.Identity identity=AxeNativeFieldTransport.identity(reply,expiry,now);
            if(!identity.matchesExpectedScope(expected))throw new IllegalArgumentException("Identity mismatch");
            System.out.print("PASS");
        }finally{
            if(connection!=null)connection.disconnect();
            java.util.Arrays.fill(raw,(byte)0);
            if(reply!=null)java.util.Arrays.fill(reply,(byte)0);
        }
    }
}
