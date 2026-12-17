package com.axesistemas.axedespacho;

import android.content.Context;
import java.net.CookieHandler;
import java.net.Proxy;
import java.net.URL;
import java.util.Arrays;
import javax.net.ssl.HttpsURLConnection;

/** Native-only integration boundary. No plugin or caller enabled in this release.
 * The vault is read only after the compiled policy passes. Never replay a command
 * after an ambiguous response; reconcile through a fresh authorized snapshot. */
final class AxeNativeFieldOperations {
    private AxeNativeFieldOperations(){}
    private static IllegalStateException denied(){return new IllegalStateException("Operação nativa não habilitada ou não confirmada.");}
    private static byte[] request(Context context,String path,byte[] body)throws Exception{
        if(!AxeNativeAuthPolicy.isOperationalLoginReady()||CookieHandler.getDefault()!=null)throw denied();
        AxeNativeHttpsExchange.Session session=AxeNativeSessionVault.readExchangeSession(context,System.currentTimeMillis());
        byte[] reply=null;
        boolean success=false;
        try{
            HttpsURLConnection connection=(HttpsURLConnection)new URL(AxeNativeAuthPolicy.REGISTERED_ISSUER+path).openConnection(Proxy.NO_PROXY);
            reply=AxeNativeFieldTransport.request(connection,path,session.handle,body);
            // A concurrent logout/replacement invalidates the response locally.
            AxeNativeHttpsExchange.Session current=AxeNativeSessionVault.readExchangeSession(context,System.currentTimeMillis());
            if(!session.handle.equals(current.handle)||session.expiresAtMs!=current.expiresAtMs)throw denied();
            success=true;return reply;
        }finally{if(!success&&reply!=null)Arrays.fill(reply,(byte)0);}
    }
    static void command(Context context,long id,String action,long revision,String note)throws Exception{
        byte[] body=AxeNativeFieldTransport.commandBody(id,action,revision,note),reply=null;
        try{
            reply=request(context,AxeNativeFieldTransport.COMMAND,body);
            AxeNativeFieldTransport.requireAck(reply,AxeNativeFieldTransport.commandAck(id,action,revision));
        }finally{Arrays.fill(body,(byte)0);if(reply!=null)Arrays.fill(reply,(byte)0);}
    }
    static void gps(Context context,double latitude,double longitude,double accuracy,long capturedAtMs)throws Exception{
        long now=System.currentTimeMillis();
        if(capturedAtMs>now||capturedAtMs<=0||now-capturedAtMs>30_000L)throw denied();
        byte[] body=AxeNativeFieldTransport.gpsBody(latitude,longitude,accuracy,capturedAtMs),reply=null;
        try{
            reply=request(context,AxeNativeFieldTransport.GPS,body);
            AxeNativeFieldTransport.requireAck(reply,"{\"success\":true}");
        }finally{Arrays.fill(body,(byte)0);if(reply!=null)Arrays.fill(reply,(byte)0);}
    }
    /** Trusted native caller owns validation of snapshot JSON and wiping bytes.
     * No UI or JS consumer is registered. */
    static byte[] snapshot(Context context)throws Exception{
        return request(context,AxeNativeFieldTransport.SNAPSHOT,null);
    }
}
