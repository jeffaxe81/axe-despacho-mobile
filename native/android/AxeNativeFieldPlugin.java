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
    private volatile boolean destroyed=false;
    private final AtomicLong lifecycle=new AtomicLong();
    private volatile CancellationSignal pendingCapture;
    private final Handler main=new Handler(Looper.getMainLooper());
    private static boolean ready(){
        return FIELD_UI_APPROVED&&AxeNativeAuthPolicy.isOperationalLoginReady();
    }
    private boolean visible(){
        Activity activity=getActivity();
        return !destroyed&&activity!=null&&!activity.isFinishing()&&activity.hasWindowFocus();
    }
    @PluginMethod public void status(PluginCall call){
        if(!ready()||!visible()){
            JSObject result=new JSObject();result.put("ready",false);call.resolve(result);return;
        }
        if(!busy.compareAndSet(false,true)){call.reject("Operação Android ocupada.");return;}
        try{
            executor.execute(()->{
                try{
                    if(!ready()||destroyed)throw new IllegalStateException();
                    AxeNativeFieldTransport.Identity scope=AxeNativeFieldOperations.identity(getContext());
                    JSObject result=new JSObject();
                    result.put("ready",true);result.put("userId",scope.userId);
                    result.put("organizationId",scope.organizationId);result.put("teamId",scope.teamId);
                    result.put("canClose",scope.canClose);result.put("expiresAtMs",scope.expiresAtMs);
                    Activity activity=getActivity();
                    if(activity==null)throw new IllegalStateException();
                    activity.runOnUiThread(()->{
                        busy.set(false);
                        if(ready()&&visible())call.resolve(result);
                        else call.reject("Sessão não confirmada.");
                    });
                }catch(Exception ignored){busy.set(false);call.reject("Sessão não confirmada.");}
            });
        }catch(Exception ignored){busy.set(false);call.reject("Sessão não confirmada.");}
    }
    private interface Read { byte[] run() throws Exception; }
    private void run(PluginCall call,Read read){
        if(!ready()||!visible()||!busy.compareAndSet(false,true)){
            call.reject("Operação Android indisponível.");return;
        }
        try{
            executor.execute(()->{
                byte[] bytes=null;
                try{
                    if(!ready()||destroyed)throw new IllegalStateException();
                    bytes=read.run();
                    // Return only the established snapshot DTO, never credentials.
                    JSObject snapshot=new JSObject(new String(bytes,StandardCharsets.UTF_8));
                    Activity activity=getActivity();
                    if(activity==null)throw new IllegalStateException();
                    activity.runOnUiThread(()->{
                        busy.set(false);
                        if(ready()&&visible())call.resolve(snapshot);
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
        run(call,()->AxeNativeFieldOperations.snapshot(getContext(),expectedScope));
    }
    @PluginMethod public void command(PluginCall call){
        if(!ready()||!visible()){call.reject("Operação Android indisponível.");return;}
        Integer id=call.getInt("incidentId"),revision=call.getInt("revision");
        String action=call.getString("action"),note=call.getString("note"),expectedScope=call.getString("expectedScope");
        if(id==null||revision==null||action==null||note==null||expectedScope==null||expectedScope.length()>64){
            call.reject("Comando inválido.");return;
        }
        run(call,()->AxeNativeFieldOperations.commandAndSnapshot(getContext(),id,action,revision,note,expectedScope));
    }
    private boolean gpsAllowed(long ticket){
        return ready()&&visible()&&lifecycle.get()==ticket&&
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
            pendingCapture=signal;
            AtomicBoolean completed=new AtomicBoolean(false);
            Runnable timeout=()->{
                if(completed.compareAndSet(false,true)){
                    pendingCapture=null;signal.cancel();rejectGps(call);
                }
            };
            main.postDelayed(timeout,20_000L);
            try{
                LocationManager manager=(LocationManager)activity.getSystemService(Activity.LOCATION_SERVICE);
                if(manager==null||!manager.isProviderEnabled(LocationManager.GPS_PROVIDER))
                    throw new IllegalStateException();
                manager.getCurrentLocation(LocationManager.GPS_PROVIDER,signal,activity.getMainExecutor(),fix->{
                    if(!completed.compareAndSet(false,true))return;
                    main.removeCallbacks(timeout);pendingCapture=null;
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
                    main.removeCallbacks(timeout);pendingCapture=null;signal.cancel();rejectGps(call);
                }
            }
        });
    }
    private void cancelGps(){
        lifecycle.incrementAndGet();
        CancellationSignal signal=pendingCapture;
        if(signal!=null)signal.cancel();
    }
    @Override protected void handleOnPause(){cancelGps();super.handleOnPause();}
    @Override protected void handleOnDestroy(){
        destroyed=true;cancelGps();executor.shutdownNow();super.handleOnDestroy();
    }
}
