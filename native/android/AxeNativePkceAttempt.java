package com.axesistemas.axedespacho;

import java.security.MessageDigest;
import java.security.SecureRandom;
import java.util.Arrays;
import java.util.Base64;

/**
 * Native-only bridge from a future verified system-browser callback to one
 * exchange invocation. No networking, WebView bridge, Activity or token store.
 * Clock supplied by native caller must be monotonic (elapsedRealtime).
 */
final class AxeNativePkceAttempt implements AutoCloseable {
    private static final long TTL = 5 * 60_000L;
    private final String redirect;
    private final String issuer;
    private final String state;
    private final String challenge;
    private final AxeNativeCallbackGuard.PendingAttempt pending;
    private byte[] verifier;

    // Trusted future native exchange must not retain either argument.
    @FunctionalInterface
    interface NativeExchange { void exchange(String code, byte[] verifier) throws Exception; }

    private AxeNativePkceAttempt(String redirect, String issuer, long now) {
        if (now <= 0 || now > Long.MAX_VALUE - TTL)
            throw invalid();
        AxeNativeCallbackGuard.validateRegisteredEndpoints(redirect,issuer);
        this.redirect=redirect;
        this.issuer=issuer;
        this.verifier=randomEncoded();
        byte[] stateBytes=randomEncoded();
        try {
            this.state=new String(stateBytes,java.nio.charset.StandardCharsets.US_ASCII);
            this.challenge=Base64.getUrlEncoder().withoutPadding().encodeToString(
                MessageDigest.getInstance("SHA-256").digest(verifier));
            this.pending=new AxeNativeCallbackGuard.PendingAttempt(state,now,now+TTL);
        } catch (Exception ignored) {
            Arrays.fill(verifier,(byte)0); verifier=null;
            throw invalid();
        } finally { Arrays.fill(stateBytes,(byte)0); }
    }

    static AxeNativePkceAttempt create(String registeredRedirect,String registeredIssuer,long elapsedNow) {
        return new AxeNativePkceAttempt(registeredRedirect,registeredIssuer,elapsedNow);
    }

    private static byte[] randomEncoded() {
        byte[] entropy=new byte[32];
        new SecureRandom().nextBytes(entropy);
        try { return Base64.getUrlEncoder().withoutPadding().encode(entropy); }
        finally { Arrays.fill(entropy,(byte)0); }
    }

    String state() { return state; }
    String challenge() { return challenge; }

    /** Burn the verifier before making any callback or future exchange. A
     * failed callback, cancellation, exception or race cannot restore it. */
    void consumeForExchange(String callback,long elapsedNow,NativeExchange exchange) {
        byte[] secret;
        synchronized(this) {
            if(verifier==null)throw invalid();
            secret=verifier;
            verifier=null;
        }
        try {
            String code=AxeNativeCallbackGuard.validateAndConsume(callback,redirect,issuer,pending,elapsedNow);
            if(exchange==null)throw invalid();
            exchange.exchange(code,secret);
        } catch(Exception ignored) {
            throw invalid();
        } finally {
            Arrays.fill(secret,(byte)0);
        }
    }

    @Override public synchronized void close() {
        if(verifier!=null)Arrays.fill(verifier,(byte)0);
        verifier=null;
    }

    private static IllegalArgumentException invalid() {
        return new IllegalArgumentException("Tentativa PKCE nativa inválida, cancelada ou consumida.");
    }
}
