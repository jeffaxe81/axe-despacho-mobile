package com.axesistemas.axedespacho;

import android.app.Activity;
import android.Manifest;
import android.content.pm.PackageManager;
import android.location.LocationManager;
import android.os.Build;
import android.os.CancellationSignal;
import android.os.Handler;
import android.os.Looper;
import java.util.concurrent.atomic.AtomicLong;
import java.util.function.BooleanSupplier;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicBoolean;

/** Candidate interface binding. No token, URL, tenant or device supplied by
 * WebView as authority. Expected scope is merely compared to the verified native identity.
 * Both gates remain closed until server RBAC and scope are approved. */
@CapacitorPlugin(name="AxeNativeField")
public final class AxeNativeFieldPlugin extends Plugin {
    private static final boolean FIELD_UI_APPROVED=false;
    private final ExecutorService executor=Executors.newSingleThreadExecutor();
    private final AtomicBoolean busy=new AtomicBoolean(false);
    private volatile boolean destroyed=false,paused=false;
    private final AtomicLong lifecycle=new AtomicLong();
    private volatile Runnable pendingCaptureCancel;
    private final Handler main=new Handler(Looper.getMainLooper());
    private static boolean ready(){
        return FIELD_UI_APPROVED&&AxeNativeAuthPolicy.isOperationalLoginReady();
    }
    private boolean visible(){
        Activity activity=getActivity();
        return !destroyed&&!paused&&activity!=null&&!activity.isFinishing()&&activity.hasWindowFocus();
    }
    private boolean operationAllowed(long ticket){
        return ready()&&visible()&&lifecycle.get()==ticket;
    }
    static JSObject unavailableStatus(){
        JSObject result=new JSObject();
        result.put("ready",false);
        if(!ready())result.put("buildDisabled",true);
        return result;
    }
    @PluginMethod public void status(PluginCall call){
        final long ticket=lifecycle.get();
        if(!operationAllowed(ticket)){
            call.resolve(unavailableStatus());return;
        }
        if(!busy.compareAndSet(false,true)){call.reject("Operação Android ocupada.");return;}
        try{
            executor.execute(()->{
                try{
                    if(!operationAllowed(ticket))throw new IllegalStateException();
                    AxeNativeFieldTransport.Identity scope=AxeNativeFieldOperations.identity(getContext(),()->operationAllowed(ticket));
                    JSObject result=new JSObject();
                    result.put("ready",true);result.put("userId",scope.userId);
                    result.put("organizationId",scope.organizationId);result.put("teamId",scope.teamId);
                    result.put("canClose",scope.canClose);result.put("expiresAtMs",scope.expiresAtMs);
                    Activity activity=getActivity();
                    if(activity==null)throw new IllegalStateException();
                    activity.runOnUiThread(()->{
                        busy.set(false);
                        if(operationAllowed(ticket))call.resolve(result);
                        else call.reject("Sessão não confirmada.");
                    });
                }catch(Exception ignored){busy.set(false);call.reject("Sessão não confirmada.");}
            });
        }catch(Exception ignored){busy.set(false);call.reject("Sessão não confirmada.");}
    }
    private interface Read { byte[] run(BooleanSupplier active) throws Exception; }
    private void run(PluginCall call,Read read){
        final long ticket=lifecycle.get();
        if(!operationAllowed(ticket)||!busy.compareAndSet(false,true)){
            call.reject("Operação Android indisponível.");return;
        }
        try{
            executor.execute(()->{
                byte[] bytes=null;
                try{
                    if(!operationAllowed(ticket))throw new IllegalStateException();
                    bytes=read.run(()->operationAllowed(ticket));
                    if(!operationAllowed(ticket))throw new IllegalStateException();
                    // Return only the established snapshot DTO, never credentials.
                    JSObject snapshot=new JSObject(new String(bytes,StandardCharsets.UTF_8));
                    Activity activity=getActivity();
                    if(activity==null)throw new IllegalStateException();
                    activity.runOnUiThread(()->{
                        busy.set(false);
                        if(operationAllowed(ticket))call.resolve(snapshot);
                        else call.reject("Consulta interrompida. Atualize a sessão.");
                    });
                }catch(Exception ignored){
                    busy.set(false);
                    call.reject("Operação não confirmada. Atualize as ocorrências antes de tentar novamente.");
                }finally{if(bytes!=null)Arrays.fill(bytes,(byte)0);}
            });
        }catch(Exception ignored){busy.set(false);call.reject("Operação Android indisponível.");}
    }
    @PluginMethod public void refresh(PluginCall call){
        String expectedScope=call.getString("expectedScope");
        if(expectedScope==null||expectedScope.length()>64){call.reject("Escopo inválido.");return;}
        run(call,active->AxeNativeFieldOperations.snapshot(getContext(),expectedScope,active));
    }
    @PluginMethod public void command(PluginCall call){
        if(!ready()||!visible()){call.reject("Operação Android indisponível.");return;}
        final int id,revision;
        try{
            id=AxeNativeFieldTransport.exactCommandInteger(call.getData().opt("incidentId"),false);
            revision=AxeNativeFieldTransport.exactCommandInteger(call.getData().opt("revision"),true);
        }catch(IllegalStateException invalid){call.reject("Comando inválido.");return;}
        String action=call.getString("action"),note=call.getString("note"),expectedScope=call.getString("expectedScope");
        if(action==null||note==null||expectedScope==null||expectedScope.length()>64){
            call.reject("Comando inválido.");return;
        }
        run(call,active->AxeNativeFieldOperations.commandAndSnapshot(getContext(),id,action,revision,note,expectedScope,active));
    }
    private boolean gpsAllowed(long ticket){
        return operationAllowed(ticket)&&
            getContext().checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION)==PackageManager.PERMISSION_GRANTED;
    }
    private void rejectGps(PluginCall call){
        busy.set(false);
        call.reject("GPS não confirmado. Atualize a sessão antes de solicitar outra captura.");
    }
    /** Explicit foreground, one-shot GNSS capture. The WebView never supplies
     * or receives coordinates; no watcher, persistence or background upload. */
    @PluginMethod public void shareGps(PluginCall call){
        String expectedScope=call.getString("expectedScope");
        long ticket=lifecycle.get();
        Activity activity=getActivity();
        if(Build.VERSION.SDK_INT<Build.VERSION_CODES.R||activity==null||expectedScope==null||
            expectedScope.length()>64||!gpsAllowed(ticket)||!busy.compareAndSet(false,true)){
            call.reject("GPS operacional indisponível.");return;
        }
        activity.runOnUiThread(()->{
            if(!gpsAllowed(ticket)){rejectGps(call);return;}
            CancellationSignal signal=new CancellationSignal();
            AtomicBoolean completed=new AtomicBoolean(false);
            Runnable timeout=new Runnable(){
                @Override public void run(){
                    if(completed.compareAndSet(false,true)){
                        main.removeCallbacks(this);pendingCaptureCancel=null;signal.cancel();rejectGps(call);
                    }
                }
            };
            // LocationManager owns the signal's listener; keep our completion independently.
            pendingCaptureCancel=timeout;
            main.postDelayed(timeout,20_000L);
            try{
                LocationManager manager=(LocationManager)activity.getSystemService(Activity.LOCATION_SERVICE);
                if(manager==null||!manager.isProviderEnabled(LocationManager.GPS_PROVIDER))
                    throw new IllegalStateException();
                manager.getCurrentLocation(LocationManager.GPS_PROVIDER,signal,activity.getMainExecutor(),fix->{
                    if(!completed.compareAndSet(false,true))return;
                    main.removeCallbacks(timeout);pendingCaptureCancel=null;
                    if(!gpsAllowed(ticket)||!AxeNativeGpsFix.isOperational(fix)){rejectGps(call);return;}
                    try{
                        executor.execute(()->{
                            try{
                                AxeNativeFieldOperations.gps(getContext(),fix,expectedScope,()->gpsAllowed(ticket));
                                main.post(()->{
                                    if(!gpsAllowed(ticket)){rejectGps(call);return;}
                                    JSObject result=new JSObject();result.put("confirmed",true);
                                    busy.set(false);call.resolve(result);
                                });
                            }catch(Exception ignored){main.post(()->rejectGps(call));}
                        });
                    }catch(Exception ignored){rejectGps(call);}
                });
            }catch(Exception ignored){
                if(completed.compareAndSet(false,true)){
                    main.removeCallbacks(timeout);pendingCaptureCancel=null;signal.cancel();rejectGps(call);
                }
            }
        });
    }
    private void invalidateForeground(){
        lifecycle.incrementAndGet();
        Runnable cancel=pendingCaptureCancel;
        if(cancel!=null)cancel.run();
    }
    @Override protected void handleOnPause(){paused=true;invalidateForeground();super.handleOnPause();}
    @Override protected void handleOnResume(){super.handleOnResume();paused=false;}
    @Override protected void handleOnDestroy(){
        destroyed=true;paused=true;invalidateForeground();executor.shutdownNow();super.handleOnDestroy();
    }
}
