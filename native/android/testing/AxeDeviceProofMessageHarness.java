package com.axesistemas.axedespacho;

import java.nio.charset.StandardCharsets;
import java.security.KeyPairGenerator;
import java.security.Signature;
import java.security.spec.ECGenParameterSpec;

public final class AxeDeviceProofMessageHarness {
    private static final String NONCE = "A".repeat(43);
    private static final String DEVICE = "a".repeat(64);
    private static final String CODE = "b".repeat(64);
    private static final long NOW = 1_800_000_000_000L;
    private static byte[] message(String nonce, String device, long user, long team, long expires) {
        return AxeDeviceProofMessage.encode(nonce,device,user,44,team,CODE,NOW,expires);
    }
    private static void rejected(Runnable action) {
        try { action.run(); } catch (IllegalArgumentException expected) { return; }
        throw new AssertionError("Invalid proof accepted");
    }
    public static void main(String[] args) throws Exception {
        byte[] actual = message(NONCE,DEVICE,31,55,NOW+60_000);
        String expected = "AXE-DISPATCH-DEVICE-PROOF-V1\ncode-exchange\n"+NONCE+"\n"+
            DEVICE+"\n31\n44\n55\n"+CODE+"\n1800000000000\n1800000060000";
        if (!expected.equals(new String(actual,StandardCharsets.UTF_8))) throw new AssertionError("Wire mismatch");
        rejected(()->message("A".repeat(42)+"B",DEVICE,31,55,NOW+60_000));
        rejected(()->message("A".repeat(42),DEVICE,31,55,NOW+60_000));
        rejected(()->message(NONCE,"A".repeat(64),31,55,NOW+60_000));
        rejected(()->message(NONCE,DEVICE,0,55,NOW+60_000));
        rejected(()->message(NONCE,DEVICE,31,9_007_199_254_740_992L,NOW+60_000));
        rejected(()->message(NONCE,DEVICE,31,55,NOW+60_001));
        KeyPairGenerator gen = KeyPairGenerator.getInstance("EC");
        gen.initialize(new ECGenParameterSpec("secp256r1"));
        var pair=gen.generateKeyPair();
        Signature signer=Signature.getInstance("SHA256withECDSA");
        signer.initSign(pair.getPrivate()); signer.update(actual);
        byte[] sig=signer.sign();
        Signature verifier=Signature.getInstance("SHA256withECDSA");
        verifier.initVerify(pair.getPublic()); verifier.update(actual);
        if (!verifier.verify(sig)) throw new AssertionError("Valid signature denied");
        verifier.initVerify(pair.getPublic()); verifier.update(message(NONCE,DEVICE,31,56,NOW+60_000));
        if (verifier.verify(sig)) throw new AssertionError("Changed team accepted");
        System.out.println("PASS: proof wire vector, six negative cases, signature and scope mutation (JDK only).");
    }
}
