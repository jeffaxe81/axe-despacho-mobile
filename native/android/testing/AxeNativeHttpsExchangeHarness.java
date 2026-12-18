package com.axesistemas.axedespacho;

import java.io.*;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.cert.Certificate;
import javax.net.ssl.HttpsURLConnection;
import javax.net.ssl.SSLContext;
import javax.net.ssl.KeyManagerFactory;
import javax.net.ssl.TrustManagerFactory;
import java.security.KeyStore;
import java.nio.file.Files;
import java.nio.file.Path;
import java.net.InetSocketAddress;
import java.net.Proxy;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import com.sun.net.httpserver.HttpsServer;
import com.sun.net.httpserver.HttpsConfigurator;

final class AxeNativeHttpsExchangeHarness {
    static final String TOKEN="AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA";
    static final String ISSUER="https://central.example.test";
    static final String REDIRECT="https://app.example.test/callback";
    static final String VERIFIER="vvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvvv";
    interface Checked {void run() throws Exception;}
    static void check(boolean ok){if(!ok)throw new AssertionError("HTTPS contract assertion failed");}
    static void denies(Checked action) throws Exception {
        boolean denied=false;
        try{action.run();}catch(Exception expected){denied=true;}
        check(denied);
    }
    static final class Fake extends HttpsURLConnection {
        int status=200;
        String media=AxeNativeHttpsExchange.MEDIA,cache="no-store",encoding=null;
        byte[] reply;
        Long declaredLength;
        boolean disconnected=false,read=false;
        ByteArrayOutputStream sent=new ByteArrayOutputStream();
        Fake(byte[] reply)throws Exception{this(reply,AxeNativeHttpsExchange.PATH);}
        Fake(byte[] reply,String path)throws Exception{super(new URL(ISSUER+path));this.reply=reply;}
        @Override public void connect(){}
        @Override public void disconnect(){disconnected=true;}
        @Override public boolean usingProxy(){return false;}
        @Override public String getCipherSuite(){return "synthetic";}
        @Override public Certificate[] getLocalCertificates(){return null;}
        @Override public Certificate[] getServerCertificates(){return null;}
        Runnable onOpen=()->{};
        @Override public OutputStream getOutputStream(){onOpen.run();return sent;}
        @Override public InputStream getInputStream(){read=true;return new ByteArrayInputStream(reply);}
        @Override public int getResponseCode(){return status;}
        @Override public String getContentType(){return media;}
        @Override public long getContentLengthLong(){return declaredLength==null?reply.length:declaredLength;}
        @Override public String getHeaderField(String key){return "Cache-Control".equals(key)?cache:"Content-Encoding".equals(key)?encoding:null;}
    }
    static byte[] wire(String text){return text.getBytes(StandardCharsets.US_ASCII);}
    /** Real JDK TLS on loopback only; certificate trust scoped to one test
     * connection. No production trust manager or hostname verifier changes. */
    static void realTls(byte[] body)throws Exception{
        Path dir=Files.createTempDirectory("axe-https-lab-");
        Path p12=dir.resolve("lab.p12");
        HttpsServer server=null;
        try{
            String keytool=Path.of(System.getProperty("java.home"),"bin","keytool").toString();
            Process process=new ProcessBuilder(keytool,"-genkeypair","-alias","lab","-keyalg","RSA",
                "-keysize","2048","-validity","1","-dname","CN=localhost","-ext","SAN=ip:127.0.0.1",
                "-storetype","PKCS12","-keystore",p12.toString(),"-storepass","lab-only-123",
                "-keypass","lab-only-123","-noprompt").redirectErrorStream(true)
                .redirectOutput(ProcessBuilder.Redirect.DISCARD).start();
            if(!process.waitFor(20,TimeUnit.SECONDS)){process.destroyForcibly();throw new IOException("keytool timeout");}
            check(process.exitValue()==0);
            char[] password="lab-only-123".toCharArray();
            KeyStore keys=KeyStore.getInstance("PKCS12");
            try(InputStream in=Files.newInputStream(p12)){keys.load(in,password);}
            KeyManagerFactory km=KeyManagerFactory.getInstance(KeyManagerFactory.getDefaultAlgorithm());
            km.init(keys,password);
            java.util.Arrays.fill(password,'\0');
            SSLContext serverTls=SSLContext.getInstance("TLS");
            serverTls.init(km.getKeyManagers(),null,null);
            KeyStore trusted=KeyStore.getInstance(KeyStore.getDefaultType());
            trusted.load(null,null);
            trusted.setCertificateEntry("lab",keys.getCertificate("lab"));
            TrustManagerFactory tm=TrustManagerFactory.getInstance(TrustManagerFactory.getDefaultAlgorithm());
            tm.init(trusted);
            SSLContext clientTls=SSLContext.getInstance("TLS");
            clientTls.init(null,tm.getTrustManagers(),null);
            AtomicInteger accepted=new AtomicInteger();
            server=HttpsServer.create(new InetSocketAddress("127.0.0.1",0),0);
            server.setHttpsConfigurator(new HttpsConfigurator(serverTls));
            server.createContext(AxeNativeHttpsExchange.PATH,exchange->{
                try{
                    byte[] actual=exchange.getRequestBody().readNBytes(AxeNativeHttpsExchange.MAX_BYTES+1);
                    if(!"POST".equals(exchange.getRequestMethod())||!java.util.Arrays.equals(body,actual)){
                        exchange.sendResponseHeaders(400,-1);return;
                    }
                    accepted.incrementAndGet();
                    byte[] reply=wire("{\"handle\":\""+TOKEN+"\",\"expiresAtMs\":"+(System.currentTimeMillis()+899_000L)+"}");
                    exchange.getResponseHeaders().set("Content-Type",AxeNativeHttpsExchange.MEDIA);
                    exchange.getResponseHeaders().set("Cache-Control","no-store");
                    exchange.sendResponseHeaders(200,reply.length);
                    exchange.getResponseBody().write(reply);
                }finally{exchange.close();}
            });
            server.start();
            URL endpoint=new URL("https://127.0.0.1:"+server.getAddress().getPort()+AxeNativeHttpsExchange.PATH);
            HttpsURLConnection untrusted=(HttpsURLConnection)endpoint.openConnection(Proxy.NO_PROXY);
            denies(()->AxeNativeHttpsExchange.exchangeConnection(untrusted,body,System.currentTimeMillis()));
            check(accepted.get()==0);
            HttpsURLConnection connection=(HttpsURLConnection)endpoint.openConnection(Proxy.NO_PROXY);
            connection.setSSLSocketFactory(clientTls.getSocketFactory());
            check(AxeNativeHttpsExchange.exchangeConnection(connection,body,System.currentTimeMillis()).handle.equals(TOKEN));
            check(accepted.get()==1);
        }finally{
            if(server!=null)server.stop(0);
            Files.deleteIfExists(p12);
            Files.deleteIfExists(dir);
        }
    }
    public static void main(String[] args)throws Exception{
        byte[] body=AxeNativeHttpsExchange.request(TOKEN,VERIFIER,"dispatch-lab",REDIRECT,TOKEN,"AA",ISSUER);
        String expected="{\"code\":\""+TOKEN+"\",\"codeVerifier\":\""+VERIFIER+"\",\"clientId\":\"dispatch-lab\",\"redirectUri\":\""+REDIRECT+"\",\"nonce\":\""+TOKEN+"\",\"signature\":\"AA\"}";
        check(java.util.Arrays.equals(body,wire(expected)));
        denies(()->AxeNativeHttpsExchange.request(TOKEN,VERIFIER,"dispatch-lab",REDIRECT,TOKEN,"AA","http://central.example.test"));
        denies(()->AxeNativeHttpsExchange.request(TOKEN,VERIFIER,"bad\"client",REDIRECT,TOKEN,"AA",ISSUER));
        denies(()->AxeNativeHttpsExchange.request(TOKEN,VERIFIER,"dispatch-lab",REDIRECT+"?x=1",TOKEN,"AA",ISSUER));
        denies(()->AxeNativeHttpsExchange.exchange(TOKEN,VERIFIER,TOKEN,"AA"));
        long now=System.currentTimeMillis();
        byte[] good=wire("{\"handle\":\""+TOKEN+"\",\"expiresAtMs\":"+(now+900_000L)+"}");
        Fake valid=new Fake(good);
        check(AxeNativeHttpsExchange.exchangeConnection(valid,body,now).handle.equals(TOKEN));
        check(valid.disconnected&&valid.read&&!valid.getInstanceFollowRedirects()&&!valid.getUseCaches());
        check("POST".equals(valid.getRequestMethod())&&valid.getConnectTimeout()==10_000&&valid.getReadTimeout()==10_000);
        check(AxeNativeHttpsExchange.MEDIA.equals(valid.getRequestProperty("Content-Type")));
        check(java.util.Arrays.equals(valid.sent.toByteArray(),body));
        for(int status:new int[]{201,301,302,307,308,401,403,429,500}){
            Fake rejected=new Fake(good);rejected.status=status;
            denies(()->AxeNativeHttpsExchange.exchangeConnection(rejected,body,now));
            check(rejected.disconnected&&!rejected.read);
        }
        Fake wrongType=new Fake(good);wrongType.media="text/plain";
        denies(()->AxeNativeHttpsExchange.exchangeConnection(wrongType,body,now));
        Fake cached=new Fake(good);cached.cache="public";
        denies(()->AxeNativeHttpsExchange.exchangeConnection(cached,body,now));
        Fake compressed=new Fake(good);compressed.encoding="gzip";
        denies(()->AxeNativeHttpsExchange.exchangeConnection(compressed,body,now));
        Fake unknownLength=new Fake(good);unknownLength.declaredLength=-1L;
        check(AxeNativeHttpsExchange.exchangeConnection(unknownLength,body,now).handle.equals(TOKEN));
        for(long length:new long[]{-2L,0L,good.length-1L,good.length+1L,4097L}){
            Fake mismatch=new Fake(good);mismatch.declaredLength=length;
            denies(()->AxeNativeHttpsExchange.exchangeConnection(mismatch,body,now));
            check(mismatch.disconnected);
        }
        for(byte[] invalid:new byte[][]{null,new byte[0],new byte[4097]}){
            Fake rejected=new Fake(good);
            denies(()->AxeNativeHttpsExchange.exchangeConnection(rejected,invalid,now));
            check(rejected.disconnected&&!rejected.read&&rejected.sent.size()==0);
        }
        Fake oversized=new Fake(new byte[4097]);
        denies(()->AxeNativeHttpsExchange.exchangeConnection(oversized,body,now));
        denies(()->AxeNativeHttpsExchange.response(good,now,now-1));
        denies(()->AxeNativeHttpsExchange.response(good,now,now+31_000));
        denies(()->AxeNativeHttpsExchange.response(wire("{\"handle\":\""+TOKEN+"\",\"expiresAtMs\":"+now+"}"),now,now));
        denies(()->AxeNativeHttpsExchange.response(wire("{\"handle\":\""+TOKEN+"\",\"expiresAtMs\":"+(now+1)+",\"role\":\"admin\"}"),now,now));
        // Same non-secret scope assertion as the WebView regression vector.
        long clock=1800000000000L,expiry=clock+60000L;
        AxeNativeFieldTransport.Identity identity=AxeNativeFieldTransport.identity(
            wire("{\"userId\":31,\"organizationId\":44,\"teamId\":55,\"canClose\":false,\"expiresAtMs\":"+expiry+"}"),expiry,clock);
        check(identity.matchesExpectedScope("31:44:55:1800000060000:false"));
        for(String changed:new String[]{null,"","32:44:55:1800000060000:false","31:45:55:1800000060000:false",
            "31:44:56:1800000060000:false","31:44:55:1800000060001:false","31:44:55:1800000060000:true"}){
            check(!identity.matchesExpectedScope(changed));
        }
        AxeNativeFieldTransport.GpsAttempts attempts=new AxeNativeFieldTransport.GpsAttempts();
        check(!attempts.book(clock+1,clock,50_000L));
        check(!attempts.book(clock-30_001L,clock,50_000L));
        check(attempts.book(clock-1000L,clock,50_000L));
        check(!attempts.book(clock-1000L,clock+20_000L,70_000L));
        check(!attempts.book(clock+1,clock+19_999L,70_000L));
        check(!attempts.book(clock+1,clock+20_000L,69_999L));
        check(!attempts.book(clock-100L,clock-1,70_000L));
        check(attempts.book(clock+19_000L,clock+20_000L,70_000L));
        check(!attempts.book(clock+39_000L,clock+40_000L,69_999L));
        // Same timestamp/elapsed time is booked once even if ACK is ambiguous.
        AxeNativeFieldTransport.GpsAttempts concurrent=new AxeNativeFieldTransport.GpsAttempts();
        AtomicInteger acceptedAttempts=new AtomicInteger();
        Thread a=new Thread(()->{if(concurrent.book(clock,clock,50_000L))acceptedAttempts.incrementAndGet();});
        Thread b=new Thread(()->{if(concurrent.book(clock,clock,50_000L))acceptedAttempts.incrementAndGet();});
        a.start();b.start();a.join();b.join();check(acceptedAttempts.get()==1);
        // JSON bridge rejects numeric strings, fractions and signed-int wrap.
        for(Object invalid:new Object[]{null,"1",true,0,-1,1.5,Double.NaN,
            Double.POSITIVE_INFINITY,2147483648L,4294967297L}){
            denies(()->AxeNativeFieldTransport.exactCommandInteger(invalid,false));
            denies(()->AxeNativeFieldTransport.exactCommandInteger(invalid,true));
        }
        check(AxeNativeFieldTransport.exactCommandInteger(1.0,false)==1);
        check(AxeNativeFieldTransport.exactCommandInteger(Integer.MAX_VALUE,false)==Integer.MAX_VALUE);
        check(AxeNativeFieldTransport.exactCommandInteger(Integer.MAX_VALUE-1,true)==Integer.MAX_VALUE-1);
        denies(()->AxeNativeFieldTransport.exactCommandInteger(Integer.MAX_VALUE,true));
        byte[] command=AxeNativeFieldTransport.commandBody(1,"accept",1,"");
        byte[] ack=wire(AxeNativeFieldTransport.commandAck(1,"accept",1));
        Fake stopped=new Fake(ack,AxeNativeFieldTransport.COMMAND);
        denies(()->AxeNativeFieldTransport.request(stopped,AxeNativeFieldTransport.COMMAND,TOKEN,command,()->false));
        check(stopped.disconnected&&!stopped.read&&stopped.sent.size()==0);
        // TLS/stream open may block; an actual lifecycle transition at that
        // boundary must prevent writing any command bytes.
        java.util.concurrent.atomic.AtomicBoolean foreground=new java.util.concurrent.atomic.AtomicBoolean(true);
        Fake pausedDuringOpen=new Fake(ack,AxeNativeFieldTransport.COMMAND);
        pausedDuringOpen.onOpen=()->foreground.set(false);
        denies(()->AxeNativeFieldTransport.request(pausedDuringOpen,AxeNativeFieldTransport.COMMAND,TOKEN,command,foreground::get));
        check(pausedDuringOpen.disconnected&&!pausedDuringOpen.read&&pausedDuringOpen.sent.size()==0);
        AtomicInteger checks=new AtomicInteger();
        Fake interrupted=new Fake(ack,AxeNativeFieldTransport.COMMAND);
        denies(()->AxeNativeFieldTransport.request(interrupted,AxeNativeFieldTransport.COMMAND,TOKEN,command,()->checks.incrementAndGet()<4));
        check(interrupted.disconnected&&!interrupted.read&&java.util.Arrays.equals(interrupted.sent.toByteArray(),command));
        AtomicInteger readChecks=new AtomicInteger();
        Fake stale=new Fake(wire("{}"),AxeNativeFieldTransport.SNAPSHOT);
        denies(()->AxeNativeFieldTransport.request(stale,AxeNativeFieldTransport.SNAPSHOT,TOKEN,null,()->readChecks.incrementAndGet()<5));
        check(stale.disconnected&&stale.read);
        Fake resumed=new Fake(wire("{}"),AxeNativeFieldTransport.SNAPSHOT);
        check(java.util.Arrays.equals(wire("{}"),AxeNativeFieldTransport.request(resumed,AxeNativeFieldTransport.SNAPSHOT,TOKEN,null,()->true)));
        check(resumed.disconnected&&resumed.read&&resumed.sent.size()==0);
        java.util.Arrays.fill(command,(byte)0);java.util.Arrays.fill(ack,(byte)0);
        System.out.println("PASS: foreground cancellation before write, after ambiguous POST, and during snapshot; fresh read only.");
        realTls(body);
        System.out.println("PASS: native HTTPS wire, loopback TLS trust, redirect denial, bounded response and disabled operational policy.");
    }
}
