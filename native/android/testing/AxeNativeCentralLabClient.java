package com.axesistemas.axedespacho;

import java.io.*;
import java.net.URL;
import java.net.Proxy;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.security.KeyStore;
import java.security.cert.CertificateFactory;
import javax.net.ssl.*;

/** CI-only subprocess for the Central MySQL smoke. Not in the APK source set. */
final class AxeNativeCentralLabClient {
    public static void main(String[] args)throws Exception{
        if(args.length!=2)throw new IllegalArgumentException("Lab arguments");
        URL endpoint=new URL(args[0]);
        if(!"https".equals(endpoint.getProtocol())||!"127.0.0.1".equals(endpoint.getHost())||
            endpoint.getPort()<=0||!AxeNativeHttpsExchange.PATH.equals(endpoint.getFile())||
            endpoint.getUserInfo()!=null||endpoint.getRef()!=null)throw new IllegalArgumentException("Loopback only");
        byte[] raw=System.in.readNBytes(4097);
        byte[] body=null;
        try{
            if(raw.length>4096)throw new IllegalArgumentException("Lab input too large");
            String[] fields=new String(raw,StandardCharsets.US_ASCII).split("\\n",-1);
            if(fields.length!=6)throw new IllegalArgumentException("Lab input format");
            body=AxeNativeHttpsExchange.request(fields[0],fields[1],fields[2],fields[3],fields[4],fields[5],"https://identity.axe.example");
            KeyStore trust=KeyStore.getInstance(KeyStore.getDefaultType());
            trust.load(null,null);
            try(InputStream in=Files.newInputStream(Path.of(args[1]))){
                trust.setCertificateEntry("ci",CertificateFactory.getInstance("X.509").generateCertificate(in));
            }
            TrustManagerFactory tm=TrustManagerFactory.getInstance(TrustManagerFactory.getDefaultAlgorithm());
            tm.init(trust);
            SSLContext tls=SSLContext.getInstance("TLS");
            tls.init(null,tm.getTrustManagers(),null);
            HttpsURLConnection connection=(HttpsURLConnection)endpoint.openConnection(Proxy.NO_PROXY);
            connection.setSSLSocketFactory(tls.getSocketFactory());
            AxeNativeHttpsExchange.Session result=AxeNativeHttpsExchange.exchangeConnection(connection,body,System.currentTimeMillis());
            // Captured by the parent CI process only. Never print this in CI logs.
            System.out.print("{\"handle\":\""+result.handle+"\",\"expiresAtMs\":"+result.expiresAtMs+"}");
        }finally{
            java.util.Arrays.fill(raw,(byte)0);
            if(body!=null)java.util.Arrays.fill(body,(byte)0);
        }
    }
}
