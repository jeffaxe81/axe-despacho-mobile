package com.axesistemas.axedespacho;

/** In-memory record of the location providers actually registered by the lab. */
final class AxeLocationLabProviderState {
    private boolean gpsRegistered;
    private boolean networkRegistered;

    void registerGps() { gpsRegistered = true; }
    void registerNetwork() { networkRegistered = true; }
    boolean hasGpsRegistration() { return gpsRegistered; }
    boolean hasNetworkRegistration() { return networkRegistered; }
    boolean hasRegistration() { return gpsRegistered || networkRegistered; }

    boolean hasUsableProvider(boolean fineGranted, boolean coarseGranted,
                              boolean gpsEnabled, boolean networkEnabled) {
        return (gpsRegistered && fineGranted && gpsEnabled)
                || (networkRegistered && (fineGranted || coarseGranted) && networkEnabled);
    }

    void clear() {
        gpsRegistered = false;
        networkRegistered = false;
    }
}
