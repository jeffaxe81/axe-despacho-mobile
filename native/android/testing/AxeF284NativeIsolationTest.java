package com.axesistemas.axedespacho;

import android.app.Activity;
import android.app.Instrumentation;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ApplicationInfo;
import android.os.SystemClock;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.WebView;
import androidx.test.platform.app.InstrumentationRegistry;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.Test;
import static org.junit.Assert.*;

/** Negative acceptance test on the disposable debug APK. No login, writes or network calls. */
public final class AxeF284NativeIsolationTest {
    private static WebView findWebView(View view){
        if(view instanceof WebView)return (WebView)view;
        if(view instanceof ViewGroup){
            ViewGroup group=(ViewGroup)view;
            for(int i=0;i<group.getChildCount();i++){
                WebView found=findWebView(group.getChildAt(i));
                if(found!=null)return found;
            }
        }
        return null;
    }
    // A positive rendered native marker prevents an empty WebView from passing.
    // Return only a fixed decision; never extract storage contents or DOM text.
    private static final String PROBE=
        "(()=>{const label=document.querySelector('.device-label');"+
        "const preview=Array.from(document.querySelectorAll('h2')).some(e=>e.textContent.trim()==='Android\\u0020\\u00b7\\u0020pr\\u00e9via t\\u00e9cnica');"+
        "if(!label||label.textContent.trim()!=='Aplicativo nativo'||!preview)return 'NOT_READY';"+
        "if(document.querySelector('[aria-label=\"Fila offline de laborat\\u00f3rio\"],form.login-form,input[type=password],nav[aria-label=\"Menu operacional\"]'))return 'VISIBLE_OPERATIONAL';"+
        "try{if(localStorage.getItem('dispatch.offline.agent.v1.durable-transitions')!==null)return 'QUEUE_PRESENT';}catch{return 'STORAGE_UNAVAILABLE';}"+
        "return 'PASS';})()";
    @Test public void nativePreviewDoesNotExposeDurableQueue() throws Exception {
        Instrumentation test=InstrumentationRegistry.getInstrumentation();
        Context app=test.getTargetContext();
        assertEquals("yes",InstrumentationRegistry.getArguments().getString("disposableEmulator"));
        assertTrue((app.getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE)!=0);
        Activity screen=test.startActivitySync(new Intent(app,MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
        try{
            long deadline=SystemClock.elapsedRealtime()+45000L;
            while(SystemClock.elapsedRealtime()<deadline){
                AtomicReference<String> result=new AtomicReference<>();
                CountDownLatch callback=new CountDownLatch(1);
                test.runOnMainSync(()->{
                    WebView web=findWebView(screen.getWindow().getDecorView());
                    if(web==null){callback.countDown();return;}
                    web.evaluateJavascript(PROBE,value->{result.set(value);callback.countDown();});
                });
                assertTrue("WebView callback timed out",callback.await(5,TimeUnit.SECONDS));
                String decision=result.get();
                if("\"PASS\"".equals(decision))return;
                if(decision!=null&&! "null".equals(decision)&&!"\"NOT_READY\"".equals(decision))
                    fail("Native F284 isolation failed");
                SystemClock.sleep(250);
            }
            fail("Native preview not rendered");
        }finally{
            test.runOnMainSync(screen::finish);
        }
    }
}
