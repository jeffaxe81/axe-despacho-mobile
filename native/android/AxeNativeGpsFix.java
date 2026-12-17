package com.axesistemas.axedespacho;

import android.location.Location;
import android.os.SystemClock;

/** Native validation at the actual Android Location boundary.
 * No location retained, no network or JS bridge. */
final class AxeNativeGpsFix {
    private AxeNativeGpsFix(){}
    static boolean isUsable(Location fix,long wallNow,long elapsedNow){
        if(fix==null||wallNow<=0||elapsedNow<=0||!fix.hasAccuracy())return false;
        long wall=fix.getTime(),elapsed=fix.getElapsedRealtimeNanos();
        double lat=fix.getLatitude(),lon=fix.getLongitude();
        float accuracy=fix.getAccuracy();
        return wall>0&&wall<=wallNow&&wallNow-wall<=30_000L&&
            elapsed>0&&elapsed<=elapsedNow&&elapsedNow-elapsed<=30_000_000_000L&&
            Double.isFinite(lat)&&Math.abs(lat)<=90&&Double.isFinite(lon)&&Math.abs(lon)<=180&&
            Float.isFinite(accuracy)&&accuracy>=0&&accuracy<=250;
    }
    static boolean isUsable(Location fix){
        return isUsable(fix,System.currentTimeMillis(),SystemClock.elapsedRealtimeNanos());
    }
}
