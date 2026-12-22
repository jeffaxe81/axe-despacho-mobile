package com.axesistemas.axedespacho;

/** No Android SDK or position data: test the registration/permission decision. */
public final class AxeLocationLabProviderStateHarness {
    private static void check(boolean condition, String label) {
        if (!condition) throw new AssertionError(label);
    }

    public static void main(String[] args) {
        AxeLocationLabProviderState providers = new AxeLocationLabProviderState();
        check(!providers.hasRegistration(), "empty state");
        check(!providers.hasUsableProvider(true, true, true, true), "enabled is not registered");

        providers.registerNetwork();
        check(providers.hasUsableProvider(false, true, true, true), "coarse registered network");
        check(!providers.hasUsableProvider(false, true, true, false), "no usable provider when network is disabled");

        providers.clear();
        providers.registerGps();
        check(providers.hasUsableProvider(true, false, true, false), "registered GPS with fine permission");
        check(!providers.hasUsableProvider(true, true, false, true), "unregistered enabled network cannot substitute GPS");
        check(!providers.hasUsableProvider(false, true, true, true), "coarse permission cannot use registered GPS");

        providers.registerNetwork();
        check(providers.hasUsableProvider(true, true, true, false), "registered GPS survives network loss");
        check(providers.hasUsableProvider(false, true, true, true), "coarse registered network survives precision downgrade");
        check(!providers.hasUsableProvider(false, false, true, true), "no usable registration without permission");
        check(!providers.hasUsableProvider(true, true, false, false), "both registered but disabled");

        providers.clear();
        check(!providers.hasRegistration(), "destroy clears registrations");
        check(!providers.hasUsableProvider(true, true, true, true), "cleared service cannot report usable provider");
        System.out.println("GPS_LAB_PROVIDER_STATE_PASS: 13 checks");
    }
}
