package io.github.cenksolac.sync;

import android.webkit.WebView;
import android.app.Instrumentation;
import android.content.Intent;
import androidx.test.platform.app.InstrumentationRegistry;
import org.junit.Test;
import java.util.concurrent.*;
import org.json.*;
import static org.junit.Assert.*;

public class SyncTest {
    private final Instrumentation runner=InstrumentationRegistry.getInstrumentation();
    private String eval(WebView web,String js)throws Exception{
        CompletableFuture<String> result=new CompletableFuture<>();
        runner.runOnMainSync(()->web.evaluateJavascript(js,result::complete));
        return result.get(6,TimeUnit.SECONDS);
    }
    @Test public void openPairAndFetch()throws Exception{
        MainActivity a=(MainActivity)runner.startActivitySync(new Intent(runner.getTargetContext(),MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
        WebView web=(WebView)((android.view.ViewGroup)a.findViewById(android.R.id.content)).getChildAt(0);
        for(int i=0;i<60;i++){
            if("true".equals(eval(web,"!!document.querySelector('[data-act=pair]')")))break;
            Thread.sleep(300);
        }
        assertTrue(eval(web,"document.body.innerText").contains("QR tara"));
        MainActivity.Bridge bridge=a.new Bridge();
        String invite=InstrumentationRegistry.getArguments().getString("invite");
        assertNotNull(invite);
        bridge.action("join",new String(android.util.Base64.decode(invite,android.util.Base64.DEFAULT),"UTF-8"));
        for(int i=0;i<60&&!new JSONObject(bridge.state()).optBoolean("online");i++)Thread.sleep(250);
        assertTrue(new JSONObject(bridge.state()).getBoolean("online"));
        bridge.action("refresh","");
        for(int i=0;i<60&&new JSONObject(bridge.state()).getJSONArray("history").length()==0;i++)Thread.sleep(250);
        JSONObject item=new JSONObject(bridge.state()).getJSONArray("history").getJSONObject(0);
        assertEquals("sample.txt",item.getString("name"));
        assertEquals("offline sample",new String(java.nio.file.Files.readAllBytes(new java.io.File(a.getFilesDir(),item.getString("id")).toPath()),"UTF-8"));
        bridge.action("lang","en");
        Thread.sleep(1600);
        assertTrue(eval(web,"document.body.innerText").contains("Overview"));
    }
}
