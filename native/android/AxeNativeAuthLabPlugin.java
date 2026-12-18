package com.axesistemas.axedespacho;

import android.app.Activity;
import android.content.pm.ApplicationInfo;
import android.os.SystemClock;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;


/**
 * Debug-only offline PKCE demonstrator. NO LOGIN, CALLBACK, TOKEN EXCHANGE,
 * AUTHORIZATION, NETWORK CALL OR APP LINK IS ENABLED.
 *
 * The PKCE verifier is a private ephemeral native byte array; it is never
 * returned to WebView JavaScript or stored in WebView storage.
 */
@CapacitorPlugin(name = "AxeNativeAuthLab")
public final class AxeNativeAuthLabPlugin extends Plugin {
    private AxeNativeAuthorizationAttempt pending;

    private boolean debugApp() {
        return (getContext().getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0;
    }

    private synchronized void erasePending() {
        if (pending != null) pending.clear();
        pending = null;
    }

    @PluginMethod
    public synchronized void prepareLab(PluginCall call) {
        // The offline lab must never run in a release APK or start when
        // Android is backgrounded/has no visible foreground Activity.
        if (!debugApp()) {
            call.reject("PKCE laboratório disponível somente em APK debug.");
            return;
        }
        Activity activity=getActivity();
        if (activity == null || activity.isFinishing() || !activity.hasWindowFocus()) {
            call.reject("Abra o aplicativo para preparar o PKCE de laboratório.");
            return;
        }
        erasePending();
        try {
            pending = new AxeNativeAuthorizationAttempt(System.currentTimeMillis(), SystemClock.elapsedRealtime());
            JSObject response = new JSObject();
            response.put("mode", "offline-lab");
            response.put("codeChallengeMethod", "S256");
            response.put("codeChallenge", pending.challenge);
            response.put("state", pending.state);
            response.put("expiresAtMs", pending.expiresAtMs());
            response.put("nativeLoginEnabled", false);
            // The verifier remains only in memory. It cannot be recovered
            // through this Plugin. No remote endpoint is contacted.
            call.resolve(response);
        } catch (Exception ignored) {
            erasePending();
            call.reject("Não foi possível preparar o PKCE de laboratório.");
        }
    }

    @PluginMethod
    public synchronized void status(PluginCall call) {
        if (pending != null && !pending.isPending(System.currentTimeMillis(), SystemClock.elapsedRealtime())) erasePending();
        JSObject result=new JSObject();
        result.put("nativeLoginEnabled", AxeNativeAuthPolicy.isOperationalLoginReady());
        result.put("authorizationEndpointEnabled", false);
        result.put("tokenExchangeEnabled", false);
        result.put("labOnly", true);
        result.put("hasPendingLabChallenge", debugApp() && pending != null);
        result.put("hasEncryptedVaultData", AxeNativeSessionVault.hasEncryptedData(getContext()));
        call.resolve(result);
    }

    @PluginMethod
    public synchronized void clearLab(PluginCall call) {
        erasePending();
        try { AxeNativeSessionVault.clear(getContext()); }
        catch (Exception ignored) {
            call.reject("Não foi possível confirmar a limpeza da sessão nativa.");
            return;
        }
        JSObject result=new JSObject();
        result.put("cleared", true);
        result.put("nativeLoginEnabled", false);
        call.resolve(result);
    }

    @Override
    protected void handleOnPause() {
        // Offline lab has no browser round trip: never retain PKCE after pause.
        erasePending();
        super.handleOnPause();
    }

    @Override
    protected void handleOnDestroy() {
        erasePending();
        super.handleOnDestroy();
    }
}
