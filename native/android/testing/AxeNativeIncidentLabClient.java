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

/** CI-only incident command client. Not copied into the Android APK or exposed to JS. */
final class AxeNativeIncidentLabClient {
    static final String PATH="/api/mobile/v1/incident-command";
    static byte[] encode(long id,String action,long revision){
        if(id<=0||id>2147483647L||revision<=0||revision>=2147483647L||
            !action.matches("accept|decline|start|pause|resume|close"))
            throw new IllegalArgumentException("Invalid lab command");
        return ("{\"incidentId\":"+id+",\"action\":\""+action+"\",\"revision\":"+revision+
            ",\"note\":\"Synthetic lab command\"}").getBytes(StandardCharsets.US_ASCII);
    }
    static String expectedStatus(String action){
        switch(action){
            case "accept":return "aceita";
            case "decline":return "aguardando_despacho";
            case "start":case "resume":return "em_atendimento";
            case "pause":return "pausada";
            case "close":return "concluida";
            default:throw new IllegalArgumentException("Invalid lab command");
        }
    }
    public static void main(String[] args)throws Exception{
        if(args.length!=2&&!(args.length==3&&"cancel-after-response".equals(args[2])))throw new IllegalArgumentException("Lab arguments");
        final boolean cancelAfterResponse=args.length==3;
        URL endpoint=new URL(args[0]);
        if(!"https".equals(endpoint.getProtocol())||!"127.0.0.1".equals(endpoint.getHost())||
            endpoint.getPort()<=0||!PATH.equals(endpoint.getFile())||
            endpoint.getUserInfo()!=null||endpoint.getRef()!=null)throw new IllegalArgumentException("Loopback only");
        byte[] raw=System.in.readNBytes(4097),body=null;
        HttpsURLConnection connection=null;
        try{
            if(raw.length>4096)throw new IllegalArgumentException("Lab input too large");
            String[] f=new String(raw,StandardCharsets.US_ASCII).split("\\n",-1);
            if(f.length!=4||!f[0].matches("[A-Za-z0-9_-]{43}")||
                !Base64.getUrlEncoder().withoutPadding().encodeToString(Base64.getUrlDecoder().decode(f[0])).equals(f[0]))
                throw new IllegalArgumentException("Invalid lab session");
            long id=Long.parseLong(f[1]),revision=Long.parseLong(f[3]);
            body=AxeNativeFieldTransport.commandBody(id,f[2],revision,"Synthetic lab command");
            String expected=AxeNativeFieldTransport.commandAck(id,f[2],revision);
            KeyStore trust=KeyStore.getInstance(KeyStore.getDefaultType());trust.load(null,null);
            try(InputStream in=Files.newInputStream(Path.of(args[1]))){
                trust.setCertificateEntry("ci",CertificateFactory.getInstance("X.509").generateCertificate(in));
            }
            TrustManagerFactory tm=TrustManagerFactory.getInstance(TrustManagerFactory.getDefaultAlgorithm());
            tm.init(trust);SSLContext tls=SSLContext.getInstance("TLS");tls.init(null,tm.getTrustManagers(),null);
            connection=(HttpsURLConnection)endpoint.openConnection(Proxy.NO_PROXY);
            connection.setSSLSocketFactory(tls.getSocketFactory());
            // CI-only interruption after HTTP status: committed mutation, no exposed ACK.
            java.util.concurrent.atomic.AtomicInteger boundaries=new java.util.concurrent.atomic.AtomicInteger();
            byte[] reply=AxeNativeFieldTransport.request(connection,AxeNativeFieldTransport.COMMAND,f[0],body,
                ()->!cancelAfterResponse||boundaries.incrementAndGet()<5);
            try{AxeNativeFieldTransport.requireAck(reply,expected);}
            finally{java.util.Arrays.fill(reply,(byte)0);}
            System.out.print("PASS");
        }finally{
            if(connection!=null)connection.disconnect();
            java.util.Arrays.fill(raw,(byte)0);
            if(body!=null)java.util.Arrays.fill(body,(byte)0);
        }
    }
}
