package com.axesistemas.axedespacho;

/**
 * HARD PRODUCTION GATE. No issuer, HTTPS App Link, client registration,
 * token endpoint or server/device attestation has been approved.
 *
 * A URL supplied by WebView JavaScript MUST NOT override these values.
 * Enable only through a separately audited native/backend release.
 */
final class AxeNativeAuthPolicy {
    static final boolean OPERATIONAL_LOGIN_ENABLED = false;
    static final String REGISTERED_CLIENT_ID = "";
    static final String REGISTERED_ISSUER = "";
    static final String VERIFIED_APP_LINK = "";

    private AxeNativeAuthPolicy() {}

    static boolean isOperationalLoginReady() {
        if (!OPERATIONAL_LOGIN_ENABLED) return false;
        return REGISTERED_CLIENT_ID.matches("[A-Za-z0-9._-]{1,100}")
                && AxeNativeCallbackGuard.isCanonicalConfiguration(REGISTERED_ISSUER, VERIFIED_APP_LINK);
    }
}
