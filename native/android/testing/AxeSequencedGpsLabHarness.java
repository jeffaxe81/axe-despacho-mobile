package com.axesistemas.axedespacho;

import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.Base64;

final class AxeSequencedGpsLabHarness {
    static void check(boolean ok,String name){if(!ok)throw new AssertionError(name);}
    static void denied(Runnable test,String name){
        try{test.run();}catch(IllegalStateException expected){return;}throw new AssertionError(name);
    }
    public static void main(String[] args){
        final long now=1800000000000L;
        final String handle=Base64.getUrlEncoder().withoutPadding().encodeToString(new byte[32]);
        try(AxeSequencedGpsLabClient.Session s=new AxeSequencedGpsLabClient.Session(handle,now+900000L)){
            denied(()->s.stage(0.01,0.02,10,now-30001,now),"stale fix");
            denied(()->s.stage(91,0.02,10,now,now),"invalid coordinates");
            denied(()->s.stage(0.01,0.02,251,now,now),"accuracy");
            s.stage(0.01,0.02,10,now,now);
            byte[] first=s.pending(now);
            String value=new String(first,StandardCharsets.US_ASCII);
            check(value.matches("\\{\\\"latitude\\\":0\\.01,\\\"longitude\\\":0\\.02,\\\"accuracyMeters\\\":10\\.0,\\\"capturedAtMs\\\":1800000000000,\\\"sequence\\\":1,\\\"idempotencyKey\\\":\\\"[A-Za-z0-9_-]{43}\\\"\\}"),"six-field wire");
            denied(()->s.stage(1,2,10,now+20000,now+20000),"never replace unacknowledged frame");
            denied(()->s.acknowledge("{\"success\":false}".getBytes(StandardCharsets.US_ASCII),now),"invalid ack");
            check(Arrays.equals(first,s.pending(now+45000)),"delayed exact retry");
            byte[] copy=s.pending(now);copy[0]=0;
            check(Arrays.equals(first,s.pending(now)),"caller cannot mutate staged body");
            s.acknowledge("{\"success\":true}".getBytes(StandardCharsets.US_ASCII),now+45000);
            denied(()->s.pending(now+45000),"confirmed frame released");
            s.stage(0.03,0.04,10,now+60000,now+60000);
            String second=new String(s.pending(now+60000),StandardCharsets.US_ASCII);
            check(second.contains("\"sequence\":2,"),"sequence increases after ACK");
            check(!second.substring(second.indexOf("\"idempotencyKey\":")).equals(value.substring(value.indexOf("\"idempotencyKey\":"))),"fresh key");
            denied(()->s.pending(now+900000),"expired session");
            denied(()->s.pending(now+60000),"expired frame remains invalidated");
        }
        try(AxeSequencedGpsLabClient.Session fresh=new AxeSequencedGpsLabClient.Session(handle,now+900000L)){
            fresh.stage(0,0,10,now,now);
            check(new String(fresh.pending(now),StandardCharsets.US_ASCII).contains("\"sequence\":1,"),"new session sequence");
            fresh.close();denied(()->fresh.pending(now),"closed session");
        }
        System.out.println("PASS: sequenced GPS wire, exact retry, invalid ACK, sequence and expiry");
    }
}