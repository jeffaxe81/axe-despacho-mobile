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
        if(args.length!=2)throw new IllegalArgumentException("Lab arguments");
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
            body=encode(id,f[2],revision);
            String expected="{\"incidentId\":"+id+",\"status\":\""+expectedStatus(f[2])+
                "\",\"statusRevision\":"+(revision+1)+"}";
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
            connection.setRequestMethod("POST");connection.setDoOutput(true);
            connection.setRequestProperty("Authorization","Bearer "+f[0]);
            connection.setRequestProperty("Content-Type",AxeNativeHttpsExchange.MEDIA);
            connection.setRequestProperty("Accept",AxeNativeHttpsExchange.MEDIA);
            connection.setRequestProperty("Cache-Control","no-store");
            connection.setFixedLengthStreamingMode(body.length);
            try(OutputStream out=connection.getOutputStream()){out.write(body);}
            int status=connection.getResponseCode();
            if(status!=200||!AxeNativeHttpsExchange.MEDIA.equals(connection.getContentType())||
                !"no-store".equals(connection.getHeaderField("Cache-Control"))||
                connection.getHeaderField("Content-Encoding")!=null||
                connection.getContentLengthLong()!=expected.length())throw new IOException("Command denied");
            try(InputStream in=connection.getInputStream()){
                byte[] reply=in.readNBytes(expected.length()+1);
                if(!expected.equals(new String(reply,StandardCharsets.US_ASCII)))
                    throw new IOException("Command acknowledgement invalid");
            }
            System.out.print("PASS");
        }finally{
            if(connection!=null)connection.disconnect();
            java.util.Arrays.fill(raw,(byte)0);
            if(body!=null)java.util.Arrays.fill(body,(byte)0);
        }
    }
}
