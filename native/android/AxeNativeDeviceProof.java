package com.axesistemas.axedespacho;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.Base64;

/** Pure Java wire contract shared with the Central. No WebView or network. */
final class AxeNativeDeviceProof {
    private static final long MAX_SAFE_INTEGER=9007199254740991L;
    private AxeNativeDeviceProof() {}
    static String b64(byte[] value) {
        return Base64.getUrlEncoder().withoutPadding().encodeToString(value);
    }
    static String fingerprint(byte[] canonicalSpki) throws Exception {
        if(canonicalSpki==null||canonicalSpki.length<1||canonicalSpki.length>120)throw invalid();
        return b64(MessageDigest.getInstance("SHA-256").digest(canonicalSpki));
    }
    static String challenge(byte[] verifier) throws Exception {
        if(verifier==null||verifier.length<43||verifier.length>128)throw invalid();
        for(byte b:verifier) {
            int v=b&0xff;
            if(!((v>='a'&&v<='z')||(v>='A'&&v<='Z')||(v>='0'&&v<='9')||
                v=='.'||v=='_'||v=='~'||v=='-'))throw invalid();
        }
        return b64(MessageDigest.getInstance("SHA-256").digest(verifier));
    }
    private static boolean valid43(String value) {
        return value!=null && value.matches("[A-Za-z0-9_-]{43}");
    }
    private static boolean id(long value) {return value>0&&value<=MAX_SAFE_INTEGER;}
    private static String hex(byte[] value) {
        StringBuilder text=new StringBuilder(value.length*2);
        for(byte b:value) {
            text.append(Character.forDigit((b&0xff)>>>4,16));
            text.append(Character.forDigit(b&15,16));
        }
        return text.toString();
    }
    static String sessionDigest(String credential) throws Exception {
        if(!canonical43(credential))throw invalid();
        return hex(MessageDigest.getInstance("SHA-256").digest(credential.getBytes(StandardCharsets.US_ASCII)));
    }
    static byte[] message(String operation,String credential,String deviceId,long userId,
                          long organizationId,long teamId,String challenge) throws Exception {
        if(!("pkce-exchange".equals(operation)||"session-rotate".equals(operation)||"session-revoke".equals(operation))||
           !valid43(credential)||!valid43(deviceId)||!id(userId)||!id(organizationId)||!id(teamId)||
           ("pkce-exchange".equals(operation)?!valid43(challenge):!"-".equals(challenge)))throw invalid();
        String digest=hex(MessageDigest.getInstance("SHA-256").digest(credential.getBytes(StandardCharsets.US_ASCII)));
        return String.join("\n","AXE-DISPATCH-DEVICE-PROOF-V1",operation,deviceId,digest,
            Long.toString(userId),Long.toString(organizationId),Long.toString(teamId),challenge)
            .getBytes(StandardCharsets.US_ASCII);
    }
    private static boolean canonical43(String value) {
        if(!valid43(value))return false;
        byte[] decoded=Base64.getUrlDecoder().decode(value);
        return decoded.length==32&&b64(decoded).equals(value);
    }
    static byte[] challengeMessage(String operation,String credential,String deviceId,long userId,
                                   long organizationId,long teamId,String nonce) throws Exception {
        if(!("enrollment-confirm".equals(operation)||"session-probe".equals(operation))||
           !canonical43(credential)||!canonical43(deviceId)||!canonical43(nonce)||
           !id(userId)||!id(organizationId)||!id(teamId))throw invalid();
        MessageDigest hash=MessageDigest.getInstance("SHA-256");
        return String.join("\n","AXE-DISPATCH-REQUEST-PROOF-V1",operation,deviceId,
            hex(hash.digest(credential.getBytes(StandardCharsets.US_ASCII))),
            hex(hash.digest(nonce.getBytes(StandardCharsets.US_ASCII))),
            Long.toString(userId),Long.toString(organizationId),Long.toString(teamId))
            .getBytes(StandardCharsets.US_ASCII);
    }
    private static IllegalArgumentException invalid() {
        return new IllegalArgumentException("Contrato de prova nativa inválido.");
    }
}
