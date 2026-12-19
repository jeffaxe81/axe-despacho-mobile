package com.axesistemas.axedespacho;

import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.content.pm.verify.domain.DomainVerificationManager;
import android.content.pm.verify.domain.DomainVerificationUserState;
import android.net.Uri;
import android.os.Build;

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

    static boolean isOperationalLoginReady(Context context) {
        if (!OPERATIONAL_LOGIN_ENABLED) return false;
        try {
            return verifiedReturn(context,new AxeNativePkceAttempt.Registration(
                REGISTERED_CLIENT_ID,REGISTERED_ISSUER,VERIFIED_APP_LINK));
        } catch (IllegalArgumentException invalid) { return false; }
    }

    // A manually selected handler is not proof of domain ownership.
    static boolean verifiedReturn(Context context,AxeNativePkceAttempt.Registration registration){
        if(context==null||registration==null||Build.VERSION.SDK_INT<31)return false;
        try {
            Uri link=Uri.parse(registration.redirect);
            DomainVerificationManager manager=context.getSystemService(DomainVerificationManager.class);
            if(manager==null)return false;
            String app=context.getPackageName();
            DomainVerificationUserState state=manager.getDomainVerificationUserState(app);
            if(state==null||!state.isLinkHandlingAllowed()||
                !Integer.valueOf(DomainVerificationUserState.DOMAIN_STATE_VERIFIED)
                    .equals(state.getHostToStateMap().get(link.getHost())))return false;
            Intent view=new Intent(Intent.ACTION_VIEW,link).addCategory(Intent.CATEGORY_BROWSABLE);
            ResolveInfo target=context.getPackageManager().resolveActivity(view,PackageManager.MATCH_DEFAULT_ONLY);
            return target!=null&&target.activityInfo!=null&&target.activityInfo.exported
                &&app.equals(target.activityInfo.packageName);
        } catch(PackageManager.NameNotFoundException|RuntimeException unavailable){return false;}
    }
}
