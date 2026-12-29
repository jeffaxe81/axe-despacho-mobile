package com.axesistemas.axedespacho;

import android.app.Activity;
import android.app.Instrumentation;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.os.BatteryManager;
import android.os.ParcelFileDescriptor;
import android.os.PowerManager;
import android.os.SystemClock;
import androidx.test.platform.app.InstrumentationRegistry;
import java.util.function.BooleanSupplier;
import org.junit.Test;
import static org.junit.Assert.*;

/** Disposable emulator only. No access to the Central or location payloads. */
public final class AxeGpsLifecycleTest {
    private static void await(String label,BooleanSupplier condition){
        await(label,condition,10000);
    }
    private static void await(String label,BooleanSupplier condition,long timeout){
        long until=SystemClock.elapsedRealtime()+timeout;
        while(!condition.getAsBoolean() && SystemClock.elapsedRealtime()<until)SystemClock.sleep(100);
        assertTrue(label,condition.getAsBoolean());
    }
    private static void shell(Instrumentation test,String command)throws Exception{
        try(ParcelFileDescriptor.AutoCloseInputStream in=new ParcelFileDescriptor.AutoCloseInputStream(
            test.getUiAutomation().executeShellCommand(command))){
            while(in.read()!=-1){ /* wait for completion without logging output */ }
        }
    }
    // Fixed stage identifiers only, safe to expose on CI failure.
    private static void stage(Instrumentation test,String stage){
        android.os.Bundle marker=new android.os.Bundle();
        marker.putString("gps_stage",stage);
        test.sendStatus(2,marker);
    }
    @Test public void visibleStartSleepAndProviderLoss() throws Exception {
        Instrumentation test=InstrumentationRegistry.getInstrumentation();
        Context app=test.getTargetContext();
        assertEquals("yes",InstrumentationRegistry.getArguments().getString("disposableEmulator"));
        stage(test,"PRECONDITIONS");
        assertFalse(AxeLocationLabService.isRunning());
        assertEquals(0,AxeLocationLabService.permittedProviders(false,false,true,true));
        assertEquals(0,AxeLocationLabService.permittedProviders(false,true,true,false));
        assertEquals(2,AxeLocationLabService.permittedProviders(false,true,true,true));
        assertEquals(3,AxeLocationLabService.permittedProviders(true,true,true,true));
        assertEquals(15000L,AxeLocationLabService.intervalMillis(1,false));
        assertEquals(20000L,AxeLocationLabService.intervalMillis(2,false));
        assertEquals(45000L,AxeLocationLabService.intervalMillis(1,true));
        assertEquals(45000L,AxeLocationLabService.intervalMillis(2,true));
        PowerManager power=app.getSystemService(PowerManager.class);
        stage(test,"LAUNCH");
        Activity screen=test.startActivitySync(new Intent(app,MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
        Intent start=new Intent(app,AxeLocationLabService.class).setAction(AxeLocationLabService.ACTION_START);
        try {
            stage(test,"VISIBLE");
            await("visible activity",screen::hasWindowFocus);
            stage(test,"START");
            test.runOnMainSync(()->screen.startForegroundService(start));
            await("service started",AxeLocationLabService::isRunning);
            assertEquals(power.isPowerSaveMode(),AxeLocationLabService.isSaving());
            if ("yes".equals(InstrumentationRegistry.getArguments().getString("holdActive"))){
                // The external emulator runner interrupts this process while
                // the foreground service is live. A normal return is a failure.
                android.os.Bundle ready=new android.os.Bundle();
                ready.putString("gps_lab","ACTIVE_READY");
                test.sendStatus(2,ready);
                SystemClock.sleep(90000);
                fail("Missing external interruption");
            }
            stage(test,"SLEEP");
            shell(test,"input keyevent KEYCODE_SLEEP");
            await("screen off",()->!power.isInteractive());
            SystemClock.sleep(1500);
            assertTrue(AxeLocationLabService.isRunning());
            stage(test,"WAKE");
            shell(test,"input keyevent KEYCODE_WAKEUP");
            shell(test,"wm dismiss-keyguard");
            await("screen awake",power::isInteractive);
            stage(test,"PROVIDER_LOSS");
            shell(test,"cmd location set-location-enabled false");
            await("service stopped",()->!AxeLocationLabService.isRunning());
            assertEquals("provider",AxeLocationLabService.getStopReason());
            assertEquals(0L,AxeLocationLabService.getLastFixAtMillis());
            stage(test,"PROVIDER_RESTORE");
            shell(test,"cmd location set-location-enabled true");
            SystemClock.sleep(1000);
            assertFalse("no automatic restart",AxeLocationLabService.isRunning());
            shell(test,"wm dismiss-keyguard");
            stage(test,"VISIBLE_AGAIN");
            shell(test,"cmd statusbar collapse");
            if(!screen.hasWindowFocus())shell(test,"am start -W -n com.axesistemas.axedespacho/.MainActivity");
            await("visible again",screen::hasWindowFocus,20000);
            test.runOnMainSync(()->screen.startForegroundService(start));
            stage(test,"MANUAL_RESTART");
            await("manual restart",AxeLocationLabService::isRunning);
            // An unplugged emulator may still report FULL or CHARGING. Force
            // the final battery broadcast on every image before asking PowerManager.
            stage(test,"BATTERY_UNPLUG");
            shell(test,"dumpsys battery unplug");
            shell(test,"dumpsys battery set level 55");
            shell(test,"cmd battery set -f status 3");
            await("simulated battery unplugged",()->{
                Intent state=app.registerReceiver(null,new IntentFilter(Intent.ACTION_BATTERY_CHANGED));
                return state!=null && state.getIntExtra(BatteryManager.EXTRA_PLUGGED,-1)==0
                    && state.getIntExtra(BatteryManager.EXTRA_LEVEL,-1)==55
                    && state.getIntExtra(BatteryManager.EXTRA_STATUS,-1)==BatteryManager.BATTERY_STATUS_DISCHARGING;
            });
            // A sticky battery intent can precede PowerManager reconciliation.
            // Retry the mode request only while the real system flag is off.
            stage(test,"BATTERY_ENTER");
            long deadline=SystemClock.elapsedRealtime()+20000L;
            while(!power.isPowerSaveMode() && SystemClock.elapsedRealtime()<deadline){
                shell(test,"cmd power set-mode 1");
                SystemClock.sleep(1000);
            }
            await("Android entered battery saver",power::isPowerSaveMode);
            await("service entered battery saver",AxeLocationLabService::isSaving,20000);
            assertTrue(power.isPowerSaveMode() && AxeLocationLabService.isRunning());
            stage(test,"BATTERY_EXIT");
            shell(test,"cmd power set-mode 0");
            await("Android left battery saver",()->!power.isPowerSaveMode());
            await("service left battery saver",()->!AxeLocationLabService.isSaving(),20000);
            assertTrue(AxeLocationLabService.isRunning());
            stage(test,"EXPLICIT_STOP");
            shell(test,"dumpsys battery reset");
            app.stopService(start);
            await("explicit stop",()->!AxeLocationLabService.isRunning());
            assertEquals(0L,AxeLocationLabService.getLastFixAtMillis());
        } finally {
            app.stopService(start);
            test.runOnMainSync(screen::finish);
        }
    }
}
