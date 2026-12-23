package com.axesistemas.axedespacho;

import android.Manifest;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Intent;
import android.content.Context;
import android.content.BroadcastReceiver;
import android.content.IntentFilter;
import android.os.PowerManager;
import android.os.SystemClock;
import android.content.pm.PackageManager;
import android.content.pm.ServiceInfo;
import android.location.Location;
import android.location.LocationListener;
import android.location.LocationManager;
import android.os.Build;
import android.os.IBinder;
import android.os.Handler;
import android.os.Looper;

/**
 * DEBUG-ONLY LAB: collect location timestamps in memory so operators can
 * test a screen-locked device. No coordinates are sent, recorded, or exposed
 * to the WebView. Production tracking requires authenticated transport.
 */
public final class AxeLocationLabService extends Service implements LocationListener {
    public static final String ACTION_START = "com.axesistemas.axedespacho.LAB_START";
    public static final String ACTION_STOP = "com.axesistemas.axedespacho.LAB_STOP";
    private static final String CHANNEL_ID = "axe_despacho_gps_lab";
    private static final int NOTIFICATION_ID = 4301;
    private static volatile boolean running = false;
    private static volatile long lastFixAtMillis = 0L;
    private LocationManager locationManager;
    private static volatile boolean saving;
    private static volatile String stopReason = "";
    private long startedNanos;
    private boolean listening;
    private boolean startedPrecise;
    // A permission change may silence location callbacks without disabling
    // the provider. Check while awake only, without alarms or wake locks.
    private final Handler main=new Handler(Looper.getMainLooper());
    private final Runnable permissionCheck=new Runnable(){
        @Override public void run(){
            if(!running)return;
            if(!permissionRetained()){ end("permission"); return; }
            // Reconcile a delayed or coalesced system power broadcast.
            if(getSystemService(PowerManager.class).isPowerSaveMode()!=saving)configure();
            if(running)main.postDelayed(this,15_000L);
        }
    };

    private boolean permissionRetained(){
        return startedPrecise
            ? checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION)==PackageManager.PERMISSION_GRANTED
            : hasLocationPermission();
    }
    private int providers;
    static final int SATELLITE=1, NETWORK=2;

    public static boolean isSaving() { return running && saving; }
    public static String getStopReason() { return stopReason; }

    static int permittedProviders(boolean fine,boolean coarse,boolean gps,boolean network) {
        return (fine && gps ? SATELLITE : 0) | ((fine || coarse) && network ? NETWORK : 0);
    }

    static long intervalMillis(int provider,boolean lowPower) {
        if (lowPower) return 45_000L;
        return provider==SATELLITE ? 15_000L : 20_000L;
    }

    private final BroadcastReceiver changes=new BroadcastReceiver() {
        @Override public void onReceive(Context context,Intent intent) {
            if (running) configure();
        }
    };

    private void configure() {
        try {
            boolean fine=checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION)==PackageManager.PERMISSION_GRANTED;
            boolean coarse=checkSelfPermission(Manifest.permission.ACCESS_COARSE_LOCATION)==PackageManager.PERMISSION_GRANTED;
            if ((startedPrecise && !fine) || (!fine && !coarse)) { end("permission"); return; }
            int next=permittedProviders(startedPrecise && fine,coarse,
                fine && locationManager.isProviderEnabled(LocationManager.GPS_PROVIDER),
                locationManager.isProviderEnabled(LocationManager.NETWORK_PROVIDER));
            if (next==0) { end("provider"); return; }
            boolean low=getSystemService(PowerManager.class).isPowerSaveMode();
            if (running && providers==next && saving==low) return;
            locationManager.removeUpdates(this);
            if ((next & SATELLITE)!=0)
                locationManager.requestLocationUpdates(LocationManager.GPS_PROVIDER,intervalMillis(SATELLITE,low),low?25f:10f,this);
            if ((next & NETWORK)!=0)
                locationManager.requestLocationUpdates(LocationManager.NETWORK_PROVIDER,intervalMillis(NETWORK,low),low?40f:20f,this);
            providers=next;
            saving=low;
            running=true;
        } catch (SecurityException denied) { end("permission"); }
          catch (RuntimeException failure) { end("unavailable"); }
    }

    private void release() {
        running=false;
        main.removeCallbacks(permissionCheck);
        startedPrecise=false;
        lastFixAtMillis=0L;
        providers=0;
        saving=false;
        if (listening) {
            listening=false;
            try { unregisterReceiver(changes); } catch (IllegalArgumentException ignored) {}
        }
        if (locationManager!=null) {
            try { locationManager.removeUpdates(this); } catch (RuntimeException ignored) {}
            locationManager=null;
        }
        try { stopForeground(true); } catch (RuntimeException ignored) {}
    }

    private void end(String reason) {
        stopReason=reason;
        release();
        stopSelf();
    }

    public static boolean isRunning() { return running; }
    public static long getLastFixAtMillis() { return lastFixAtMillis; }

    @Override
    public IBinder onBind(Intent intent) { return null; }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent==null || !ACTION_START.equals(intent.getAction()) || !isDebuggable()) {
            end("");
            return START_NOT_STICKY;
        }
        if (!hasLocationPermission()) {
            end("permission");
            return START_NOT_STICKY;
        }
        if (running) { configure(); return START_NOT_STICKY; }
        startedPrecise=checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION)==PackageManager.PERMISSION_GRANTED;
        startedNanos=SystemClock.elapsedRealtimeNanos();
        stopReason="";
        try {
            createChannel();
            Notification notification = notification();
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                startForeground(NOTIFICATION_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION);
            } else {
                startForeground(NOTIFICATION_ID, notification);
            }
            locationManager = (LocationManager) getSystemService(LOCATION_SERVICE);
            IntentFilter filter=new IntentFilter(PowerManager.ACTION_POWER_SAVE_MODE_CHANGED);
            filter.addAction(LocationManager.PROVIDERS_CHANGED_ACTION);
            if (Build.VERSION.SDK_INT>=33) registerReceiver(changes,filter,Context.RECEIVER_NOT_EXPORTED);
            else registerReceiver(changes,filter);
            listening=true;
            configure();
            if(running)main.postDelayed(permissionCheck,15_000L);
            return START_NOT_STICKY;
        } catch (Exception ignored) {
            end("unavailable");
            return START_NOT_STICKY;
        }
    }

    @Override
    public void onLocationChanged(Location location) {
        // Timestamp only, never cache or print latitude/longitude.
        if (!running) return;
        if (!permissionRetained()) { end("permission"); return; }
        if (location==null || location.getElapsedRealtimeNanos()<startedNanos ||
            location.getElapsedRealtimeNanos()>SystemClock.elapsedRealtimeNanos()) return;
        if (LocationManager.GPS_PROVIDER.equals(location.getProvider())) {
            if ((providers & SATELLITE)==0) return;
            if (checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION)!=PackageManager.PERMISSION_GRANTED) {
                configure(); return;
            }
        } else if (!LocationManager.NETWORK_PROVIDER.equals(location.getProvider()) || (providers & NETWORK)==0) return;
        if (location.hasAccuracy() && location.getAccuracy()>=0f && location.getAccuracy() <= 500f) {
            long time = location.getTime();
            long now = System.currentTimeMillis();
            if (time > lastFixAtMillis && time <= now && now - time <= 30_000L) {
                // Never replace a newer timestamp with an out-of-order GPS fix.
                // No latitude, longitude or other private location value is kept.
                lastFixAtMillis = time;
            }
        }
    }

    @Override
    public void onProviderDisabled(String provider) {
        if (running) configure();
    }

    @Override
    public void onTaskRemoved(Intent rootIntent) {
        // In laboratory mode a forced application dismissal ends tracking.
        end("interrupted");
        super.onTaskRemoved(rootIntent);
    }

    @Override
    public void onDestroy() {
        release();
        super.onDestroy();
    }

    private boolean hasLocationPermission() {
        return checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED
                || checkSelfPermission(Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED;
    }

    private boolean isDebuggable() {
        return (getApplicationInfo().flags & android.content.pm.ApplicationInfo.FLAG_DEBUGGABLE) != 0;
    }

    private void createChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationChannel channel = new NotificationChannel(
                    CHANNEL_ID, "GPS de laboratório AXE Despacho", NotificationManager.IMPORTANCE_LOW);
            channel.setDescription("Indica testes locais de GPS sem envio de coordenadas.");
            NotificationManager manager = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
            manager.createNotificationChannel(channel);
        }
    }

    private Notification notification() {
        Intent stop = new Intent(this, AxeLocationLabService.class).setAction(ACTION_STOP);
        int flags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) flags |= PendingIntent.FLAG_IMMUTABLE;
        PendingIntent stopAction = PendingIntent.getService(this, 4301, stop, flags);
        Notification.Builder builder = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                ? new Notification.Builder(this, CHANNEL_ID)
                : new Notification.Builder(this);
        return builder
                .setSmallIcon(android.R.drawable.ic_menu_mylocation)
                .setContentTitle("AXE Despacho - TESTE GPS")
                .setContentText("Rastreamento local de laboratório. Nenhum dado enviado.")
                .setOngoing(true)
                .setOnlyAlertOnce(true)
                .addAction(android.R.drawable.ic_menu_close_clear_cancel, "Encerrar teste GPS", stopAction)
                .build();
    }
}
