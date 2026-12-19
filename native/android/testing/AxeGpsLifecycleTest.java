package com.axesistemas.axedespacho;

import android.app.Activity;
import android.app.Instrumentation;
import android.content.Context;
import android.content.Intent;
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
        long until=SystemClock.elapsedRealtime()+10000;
        while(!condition.getAsBoolean() && SystemClock.elapsedRealtime()<until)SystemClock.sleep(100);
        assertTrue(label,condition.getAsBoolean());
    }
    private static void shell(Instrumentation test,String command)throws Exception{
        try(ParcelFileDescriptor.AutoCloseInputStream in=new ParcelFileDescriptor.AutoCloseInputStream(
            test.getUiAutomation().executeShellCommand(command))){
            while(in.read()!=-1){ /* wait for completion without logging output */ }
        }
    }
    @Test public void visibleStartSleepAndProviderLoss() throws Exception {
        Instrumentation test=InstrumentationRegistry.getInstrumentation();
        Context app=test.getTargetContext();
        assertEquals("yes",InstrumentationRegistry.getArguments().getString("disposableEmulator"));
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
        Activity screen=test.startActivitySync(new Intent(app,MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
        Intent start=new Intent(app,AxeLocationLabService.class).setAction(AxeLocationLabService.ACTION_START);
        try {
            await("visible activity",screen::hasWindowFocus);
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
            shell(test,"dumpsys battery unplug");
            shell(test,"cmd power set-mode 1");
            await("battery saver on",()->power.isPowerSaveMode() && AxeLocationLabService.isSaving());
            shell(test,"cmd power set-mode 0");
            await("battery saver off",()->!power.isPowerSaveMode() && !AxeLocationLabService.isSaving());
            shell(test,"dumpsys battery reset");
            shell(test,"input keyevent KEYCODE_SLEEP");
            await("screen off",()->!power.isInteractive());
            SystemClock.sleep(1500);
            assertTrue(AxeLocationLabService.isRunning());
            shell(test,"input keyevent KEYCODE_WAKEUP");
            shell(test,"wm dismiss-keyguard");
            await("screen awake",power::isInteractive);
            shell(test,"cmd location set-location-enabled false");
            await("service stopped",()->!AxeLocationLabService.isRunning());
            assertEquals("provider",AxeLocationLabService.getStopReason());
            assertEquals(0L,AxeLocationLabService.getLastFixAtMillis());
            shell(test,"cmd location set-location-enabled true");
            SystemClock.sleep(1000);
            assertFalse("no automatic restart",AxeLocationLabService.isRunning());
            await("visible again",screen::hasWindowFocus);
            test.runOnMainSync(()->screen.startForegroundService(start));
            await("manual restart",AxeLocationLabService::isRunning);
            app.stopService(start);
            await("explicit stop",()->!AxeLocationLabService.isRunning());
            assertEquals(0L,AxeLocationLabService.getLastFixAtMillis());
        } finally {
            app.stopService(start);
            test.runOnMainSync(screen::finish);
        }
    }
}
