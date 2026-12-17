package com.axesistemas.axedespacho;

import java.nio.charset.StandardCharsets;
import java.util.Base64;

/** Offline canonical message contract matching the backend candidate. */
final class AxeDeviceProofMessage {
    static final long TTL_MS = 60_000L;
    private static final long MAX_SAFE = 9_007_199_254_740_991L;
    private AxeDeviceProofMessage() {}
    private static boolean hash(String value) {
        return value != null && value.matches("[0-9a-f]{64}");
    }
    private static boolean id(long value) { return value > 0 && value <= MAX_SAFE; }
    private static IllegalArgumentException invalid() {
        return new IllegalArgumentException("Desafio de dispositivo inválido.");
    }
    static byte[] encode(String nonce, String deviceHash, long user, long organization,
                         long team, String codeHash, long issuedAt, long expiresAt) {
        if (nonce == null || !nonce.matches("[A-Za-z0-9_-]{43}") ||
            !hash(deviceHash) || !hash(codeHash) || !id(user) ||
            !id(organization) || !id(team) || !id(issuedAt) ||
            issuedAt > MAX_SAFE - TTL_MS || expiresAt != issuedAt + TTL_MS) throw invalid();
        byte[] decoded = Base64.getUrlDecoder().decode(nonce);
        if (decoded.length != 32 || !Base64.getUrlEncoder().withoutPadding()
            .encodeToString(decoded).equals(nonce)) throw invalid();
        return String.join("\n", "AXE-DISPATCH-DEVICE-PROOF-V1", "code-exchange",
            nonce, deviceHash, Long.toString(user), Long.toString(organization),
            Long.toString(team), codeHash, Long.toString(issuedAt),
            Long.toString(expiresAt)).getBytes(StandardCharsets.UTF_8);
    }
}
