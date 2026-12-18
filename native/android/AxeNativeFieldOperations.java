package com.axesistemas.axedespacho;

import android.content.Context;
import java.net.CookieHandler;
import java.net.Proxy;
import java.net.URL;
import java.util.Arrays;
import java.util.function.BooleanSupplier;
import android.os.SystemClock;
import android.location.Location;
import javax.net.ssl.HttpsURLConnection;

/** Native-only integration boundary. The bridge remains disabled in this release.
 * The vault is read only after the compiled policy passes. Never replay a command
 * after an ambiguous response; reconcile through a fresh authorized snapshot. */
final class AxeNativeFieldOperations {
    private AxeNativeFieldOperations(){}
    private static final AxeNativeFieldTransport.GpsAttempts GPS_ATTEMPTS=new AxeNativeFieldTransport.GpsAttempts();
    private static IllegalStateException denied(){return new IllegalStateException("Operação nativa não habilitada ou não confirmada.");}
    private static AxeNativeHttpsExchange.Session authorizedSession(Context context)throws Exception{
        if(!AxeNativeAuthPolicy.isOperationalLoginReady()||CookieHandler.getDefault()!=null)throw denied();
        return AxeNativeSessionVault.readExchangeSession(context,System.currentTimeMillis());
    }
    private static void requireSameSession(Context context,AxeNativeHttpsExchange.Session session)throws Exception{
        AxeNativeHttpsExchange.Session current=authorizedSession(context);
        if(!session.handle.equals(current.handle)||session.expiresAtMs!=current.expiresAtMs)throw denied();
    }
    private static void requireActive(BooleanSupplier active){
        if(active==null||!active.getAsBoolean())throw denied();
    }
    private static byte[] request(Context context,String path,byte[] body)throws Exception{
        return request(context,path,body,authorizedSession(context),()->true);
    }
    private static byte[] request(Context context,String path,byte[] body,AxeNativeHttpsExchange.Session session,BooleanSupplier active)throws Exception{
        requireActive(active);
        requireSameSession(context,session);
        requireActive(active);
        byte[] reply=null;
        boolean success=false;
        try{
            HttpsURLConnection connection=(HttpsURLConnection)new URL(AxeNativeAuthPolicy.REGISTERED_ISSUER+path).openConnection(Proxy.NO_PROXY);
            reply=AxeNativeFieldTransport.request(connection,path,session.handle,body,active);
            // A concurrent logout/replacement invalidates the response locally.
            requireSameSession(context,session);
            requireActive(active);
            success=true;return reply;
        }finally{if(!success&&reply!=null)Arrays.fill(reply,(byte)0);}
    }
    private static AxeNativeFieldTransport.Identity identity(Context context,AxeNativeHttpsExchange.Session session,BooleanSupplier active)throws Exception{
        byte[] reply=request(context,AxeNativeFieldTransport.IDENTITY,null,session,active);
        try{return AxeNativeFieldTransport.identity(reply,session.expiresAtMs,System.currentTimeMillis());}
        finally{Arrays.fill(reply,(byte)0);}
    }
    static AxeNativeFieldTransport.Identity identity(Context context)throws Exception{
        return identity(context,()->true);
    }
    static AxeNativeFieldTransport.Identity identity(Context context,BooleanSupplier active)throws Exception{
        requireActive(active);
        return identity(context,authorizedSession(context),active);
    }
    static void command(Context context,long id,String action,long revision,String note)throws Exception{
        byte[] body=AxeNativeFieldTransport.commandBody(id,action,revision,note),reply=null;
        try{
            reply=request(context,AxeNativeFieldTransport.COMMAND,body);
            AxeNativeFieldTransport.requireAck(reply,AxeNativeFieldTransport.commandAck(id,action,revision));
        }finally{Arrays.fill(body,(byte)0);if(reply!=null)Arrays.fill(reply,(byte)0);}
    }
    /** A command is never retried. Its follow-up snapshot is bound to the
     * same session, including when logout happens between the two requests. */
    static byte[] commandAndSnapshot(Context context,long id,String action,long revision,String note,String expectedScope)throws Exception{
        return commandAndSnapshot(context,id,action,revision,note,expectedScope,()->true);
    }
    static byte[] commandAndSnapshot(Context context,long id,String action,long revision,String note,String expectedScope,BooleanSupplier active)throws Exception{
        requireActive(active);
        AxeNativeHttpsExchange.Session session=authorizedSession(context);
        AxeNativeFieldTransport.Identity scope=identity(context,session,active);
        if(!scope.matchesExpectedScope(expectedScope))throw denied();
        if("close".equals(action)&&!scope.canClose)throw denied();
        byte[] body=AxeNativeFieldTransport.commandBody(id,action,revision,note),reply=null;
        try{
            reply=request(context,AxeNativeFieldTransport.COMMAND,body,session,active);
            AxeNativeFieldTransport.requireAck(reply,AxeNativeFieldTransport.commandAck(id,action,revision));
            return boundSnapshot(context,session,expectedScope,active);
        }finally{Arrays.fill(body,(byte)0);if(reply!=null)Arrays.fill(reply,(byte)0);}
    }
    /** Only the native Location callback may supply a fix. The UI supplies
     * a non-secret expectation, never geographic data or a session handle. */
    static void gps(Context context,Location fix,String expectedScope,BooleanSupplier foreground)throws Exception{
        requireActive(foreground);
        AxeNativeHttpsExchange.Session session=authorizedSession(context);
        if(!foreground.getAsBoolean()||!AxeNativeGpsFix.isOperational(fix))throw denied();
        AxeNativeFieldTransport.Identity scope=identity(context,session,foreground);
        if(!scope.matchesExpectedScope(expectedScope))throw denied();
        // Identity lookup may take time, so re-check the actual fix and consent
        // immediately before booking a non-retriable transmission attempt.
        long wall=System.currentTimeMillis(),elapsed=SystemClock.elapsedRealtimeNanos();
        if(!foreground.getAsBoolean()||!AxeNativeGpsFix.isOperational(fix,wall,elapsed)||
            fix.getTime()<session.expiresAtMs-900_000L||
            !GPS_ATTEMPTS.book(fix.getTime(),wall,elapsed/1_000_000L))throw denied();
        byte[] body=AxeNativeFieldTransport.gpsBody(fix.getLatitude(),fix.getLongitude(),fix.getAccuracy(),fix.getTime()),reply=null;
        try{
            if(!foreground.getAsBoolean())throw denied();
            reply=request(context,AxeNativeFieldTransport.GPS,body,session,foreground);
            AxeNativeFieldTransport.requireAck(reply,"{\"success\":true}");
            if(!foreground.getAsBoolean()||!identity(context,session,foreground).matchesExpectedScope(expectedScope))throw denied();
        }finally{Arrays.fill(body,(byte)0);if(reply!=null)Arrays.fill(reply,(byte)0);}
    }
    /** The expectation from the UI is only a consistency assertion, never
     * authority or a value forwarded to the server. The native session and
     * server identity are revalidated before and after the snapshot. */
    private static byte[] boundSnapshot(Context context,AxeNativeHttpsExchange.Session session,String expectedScope,BooleanSupplier active)throws Exception{
        if(!identity(context,session,active).matchesExpectedScope(expectedScope))throw denied();
        byte[] reply=request(context,AxeNativeFieldTransport.SNAPSHOT,null,session,active);
        boolean success=false;
        try{
            if(!identity(context,session,active).matchesExpectedScope(expectedScope))throw denied();
            success=true;return reply;
        }finally{if(!success)Arrays.fill(reply,(byte)0);}
    }
    static byte[] snapshot(Context context,String expectedScope)throws Exception{
        return snapshot(context,expectedScope,()->true);
    }
    static byte[] snapshot(Context context,String expectedScope,BooleanSupplier active)throws Exception{
        requireActive(active);
        return boundSnapshot(context,authorizedSession(context),expectedScope,active);
    }
}
