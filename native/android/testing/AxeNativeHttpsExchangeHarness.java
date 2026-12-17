package com.axesistemas.axedespacho;

import java.io.*;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.cert.Certificate;
import javax.net.ssl.HttpsURLConnection;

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
        Fake(byte[] reply)throws Exception{super(new URL(ISSUER+AxeNativeHttpsExchange.PATH));this.reply=reply;}
        @Override public void connect(){}
        @Override public void disconnect(){disconnected=true;}
        @Override public boolean usingProxy(){return false;}
        @Override public String getCipherSuite(){return "synthetic";}
        @Override public Certificate[] getLocalCertificates(){return null;}
        @Override public Certificate[] getServerCertificates(){return null;}
        @Override public OutputStream getOutputStream(){return sent;}
        @Override public InputStream getInputStream(){read=true;return new ByteArrayInputStream(reply);}
        @Override public int getResponseCode(){return status;}
        @Override public String getContentType(){return media;}
        @Override public long getContentLengthLong(){return declaredLength==null?reply.length:declaredLength;}
        @Override public String getHeaderField(String key){return "Cache-Control".equals(key)?cache:"Content-Encoding".equals(key)?encoding:null;}
    }
    static byte[] wire(String text){return text.getBytes(StandardCharsets.US_ASCII);}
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
        System.out.println("PASS: native HTTPS wire, redirect denial, bounded response and disabled operational policy (simulated connection; no TLS handshake).");
    }
}
