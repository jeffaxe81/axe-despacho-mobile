package com.axesistemas.axedespacho;

import java.io.InputStream;
import java.io.OutputStream;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.Base64;
import java.util.function.BooleanSupplier;
import javax.net.ssl.HttpsURLConnection;

/** Native-only field wire implementation. No bridge, credentials or origin
 * supplied by JavaScript. Production entry is gated separately in the vault facade. */
final class AxeNativeFieldTransport {
    static final String COMMAND="/api/mobile/v1/incident-command";
    static final String GPS="/api/mobile/v1/gps";
    static final String SNAPSHOT="/api/mobile/v1/field-snapshot";
    static final String IDENTITY="/api/mobile/v1/field-identity";
    static final int MAX_SNAPSHOT=262144;
    private AxeNativeFieldTransport(){}
    private static IllegalStateException denied(){return new IllegalStateException("Operação móvel não confirmada.");}
    static String expectedStatus(String action){
        if(action==null)throw denied();
        switch(action){
            case "accept":return "aceita";
            case "decline":return "aguardando_despacho";
            case "start":case "resume":return "em_atendimento";
            case "pause":return "pausada";
            case "close":return "concluida";
            default:throw denied();
        }
    }
    private static String quoted(String value){
        StringBuilder out=new StringBuilder("\"");
        for(int i=0;i<value.length();i++){
            char c=value.charAt(i);
            if(c=='"'||c=='\\')out.append('\\').append(c);
            else if(c<32)out.append(String.format(java.util.Locale.ROOT,"\\u%04x",(int)c));
            else if(Character.isHighSurrogate(c)){
                if(i+1>=value.length()||!Character.isLowSurrogate(value.charAt(i+1)))throw denied();
                out.append(c).append(value.charAt(++i));
            }else if(Character.isLowSurrogate(c))throw denied();
            else out.append(c);
        }
        return out.append('"').toString();
    }
    /** Reject coercion/truncation at the JSON bridge, before any network I/O.
     * The terminal revision is readable but cannot be incremented. */
    static int exactCommandInteger(Object raw,boolean revision){
        if(!(raw instanceof Number))throw denied();
        double value=((Number)raw).doubleValue();
        double max=revision?Integer.MAX_VALUE-1L:Integer.MAX_VALUE;
        if(!Double.isFinite(value)||value<1||value>max||value!=Math.floor(value))throw denied();
        return (int)value;
    }
    static byte[] commandBody(long id,String action,long revision,String note){
        expectedStatus(action);
        if(id<=0||id>Integer.MAX_VALUE||revision<=0||revision>=Integer.MAX_VALUE||
            note==null||note.length()>1000||!note.equals(note.trim())||
            (!"accept".equals(action)&&!"decline".equals(action)&&note.length()<3))throw denied();
        byte[] bytes=("{\"incidentId\":"+id+",\"action\":"+quoted(action)+",\"revision\":"+revision+
            ",\"note\":"+quoted(note)+"}").getBytes(StandardCharsets.UTF_8);
        if(bytes.length>AxeNativeHttpsExchange.MAX_BYTES){Arrays.fill(bytes,(byte)0);throw denied();}
        return bytes;
    }
    static byte[] gpsBody(double lat,double lon,double accuracy,long captured){
        if(!Double.isFinite(lat)||Math.abs(lat)>90||!Double.isFinite(lon)||Math.abs(lon)>180||
            !Double.isFinite(accuracy)||accuracy<0||accuracy>250||captured<=0||
            captured>9007199254740991L)throw denied();
        return ("{\"latitude\":"+lat+",\"longitude\":"+lon+",\"accuracyMeters\":"+accuracy+
            ",\"capturedAtMs\":"+captured+"}").getBytes(StandardCharsets.US_ASCII);
    }
    static String commandAck(long id,String action,long revision){
        return "{\"incidentId\":"+id+",\"status\":\""+expectedStatus(action)+
            "\",\"statusRevision\":"+(revision+1)+"}";
    }
    /** Volatile, process-wide attempt gate. No coordinates or session handles
     * retained. Even a lost ACK consumes the attempt; never retry a fix. */
    static final class GpsAttempts {
        private long lastWall,lastElapsed,lastFix;
        synchronized boolean book(long fixAt,long wall,long elapsed){
            if(wall<=0||elapsed<=0||fixAt<=0||fixAt>wall||wall-fixAt>30_000L)return false;
            if(lastWall!=0&&(wall<lastWall||elapsed<lastElapsed||
                wall-lastWall<20_000L||elapsed-lastElapsed<20_000L||fixAt<=lastFix))return false;
            lastWall=wall;lastElapsed=elapsed;lastFix=fixAt;return true;
        }
    }
    private static boolean canonicalHandle(String handle){
        if(handle==null||!handle.matches("[A-Za-z0-9_-]{43}"))return false;
        byte[] decoded=Base64.getUrlDecoder().decode(handle);
        try{return decoded.length==32&&Base64.getUrlEncoder().withoutPadding().encodeToString(decoded).equals(handle);}
        finally{Arrays.fill(decoded,(byte)0);}
    }
    /** Caller owns TLS connection creation. No retry or redirect; bounded response. */
    static byte[] request(HttpsURLConnection connection,String path,String handle,byte[] body)throws Exception{
        return request(connection,path,handle,body,()->true);
    }
    private static void requireActive(BooleanSupplier active){
        if(active==null||!active.getAsBoolean())throw denied();
    }
    /** A cancelled POST may have committed; never retry. */
    static byte[] request(HttpsURLConnection connection,String path,String handle,byte[] body,BooleanSupplier active)throws Exception{
        byte[] reply=null;boolean success=false;
        long start=System.nanoTime();
        try{
            requireActive(active);
            if(!canonicalHandle(handle))throw denied();
            URL url=connection.getURL();
            boolean snapshot=SNAPSHOT.equals(path);
            boolean readOnly=snapshot||IDENTITY.equals(path);
            if(!"https".equals(url.getProtocol())||!path.equals(url.getFile())||url.getUserInfo()!=null||url.getRef()!=null||
                (!readOnly&&!GPS.equals(path)&&!COMMAND.equals(path))||
                (readOnly?body!=null:body==null||body.length==0||body.length>AxeNativeHttpsExchange.MAX_BYTES))throw denied();
            connection.setInstanceFollowRedirects(false);
            connection.setUseCaches(false);
            connection.setConnectTimeout(10000);connection.setReadTimeout(10000);
            connection.setRequestMethod(readOnly?"GET":"POST");
            connection.setRequestProperty("Authorization","Bearer "+handle);
            connection.setRequestProperty("Accept",AxeNativeHttpsExchange.MEDIA);
            connection.setRequestProperty("Cache-Control","no-store");
            if(!readOnly){
                connection.setDoOutput(true);
                connection.setRequestProperty("Content-Type",AxeNativeHttpsExchange.MEDIA);
                connection.setFixedLengthStreamingMode(body.length);
                requireActive(active);
                try(OutputStream out=connection.getOutputStream()){
                    requireActive(active);
                    out.write(body);
                }
            }
            requireActive(active);
            int status=connection.getResponseCode();
            requireActive(active);
            if(status!=200||!AxeNativeHttpsExchange.MEDIA.equals(connection.getContentType())||
                !"no-store".equals(connection.getHeaderField("Cache-Control"))||
                connection.getHeaderField("Content-Encoding")!=null)throw denied();
            long length=connection.getContentLengthLong();
            if(length<=0||length>(snapshot?MAX_SNAPSHOT:256))throw denied();
            reply=new byte[(int)length];
            try(InputStream in=connection.getInputStream()){
                int offset=0;
                while(offset<reply.length){
                    requireActive(active);
                    int n=in.read(reply,offset,reply.length-offset);
                    if(n<=0||System.nanoTime()-start>30_000_000_000L)throw denied();
                    offset+=n;
                }
                if(in.read()!=-1||System.nanoTime()-start>30_000_000_000L)throw denied();
            }
            requireActive(active);
            success=true;return reply;
        }catch(Exception failure){throw denied();}
        finally{if(!success&&reply!=null)Arrays.fill(reply,(byte)0);connection.disconnect();}
    }
    static final class Identity {
        final int userId,organizationId,teamId;
        final boolean canClose;
        final long expiresAtMs;
        Identity(int userId,int organizationId,int teamId,boolean canClose,long expiresAtMs){
            this.userId=userId;this.organizationId=organizationId;this.teamId=teamId;
            this.canClose=canClose;this.expiresAtMs=expiresAtMs;
        }
        /** Non-secret assertion; the verified server identity remains the authority. */
        boolean matchesExpectedScope(String expected){
            return (userId+":"+organizationId+":"+teamId+":"+expiresAtMs+":"+canClose).equals(expected);
        }
    }
    static Identity identity(byte[] bytes,long sessionExpiry,long now){
        if(bytes==null||bytes.length>256||now<=0||sessionExpiry<=now)throw denied();
        String value=new String(bytes,StandardCharsets.US_ASCII);
        java.util.regex.Matcher match=java.util.regex.Pattern.compile(
            "\\{\\\"userId\\\":([1-9][0-9]{0,9}),\\\"organizationId\\\":([1-9][0-9]{0,9}),\\\"teamId\\\":([1-9][0-9]{0,9}),\\\"canClose\\\":(true|false),\\\"expiresAtMs\\\":([1-9][0-9]{0,15})\\}").matcher(value);
        if(!match.matches())throw denied();
        try{
            long expiry=Long.parseLong(match.group(5));
            if(expiry!=sessionExpiry)throw denied();
            return new Identity(Integer.parseInt(match.group(1)),Integer.parseInt(match.group(2)),
                Integer.parseInt(match.group(3)),Boolean.parseBoolean(match.group(4)),expiry);
        }catch(NumberFormatException invalid){throw denied();}
    }
    static void requireAck(byte[] reply,String expected){
        if(reply==null||!Arrays.equals(reply,expected.getBytes(StandardCharsets.US_ASCII)))throw denied();
    }
}
