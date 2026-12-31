package io.github.cenksolac.sync;

import android.app.Activity;
import android.content.*;
import android.database.Cursor;
import android.net.Uri;
import android.os.*;
import android.provider.OpenableColumns;
import android.view.*;
import android.webkit.*;
import com.google.zxing.integration.android.IntentIntegrator;
import com.google.zxing.integration.android.IntentResult;
import java.io.*;
import java.net.*;
import java.security.MessageDigest;
import java.security.cert.X509Certificate;
import java.security.cert.CertificateException;
import java.util.*;
import java.util.concurrent.*;
import javax.net.ssl.*;
import org.json.*;

public final class MainActivity extends Activity {
    private WebView web;
    private SharedPreferences prefs;
    private final ExecutorService worker=Executors.newSingleThreadExecutor();
    private final Handler handler=new Handler(Looper.getMainLooper());
    private JSONObject peer;
    private JSONArray history=new JSONArray(), files=new JSONArray();
    private volatile String view="{}", exporting="";
    private volatile boolean active, busy;
    private boolean online, auto, remoteAuto;
    private volatile HttpsURLConnection current;
    private SSLSocketFactory sockets;
    private String lang, error="";
    private JSONObject progress;
    private static final int OPEN=41, SAVE=42;
    static final int LIMIT=256*1024*1024;
    private static final String ASSETS="https://appassets.androidplatform.net/";
    private interface Job { void run() throws Exception; }

    @Override public void onCreate(Bundle b){
        super.onCreate(b);
        prefs=getSharedPreferences("local",MODE_PRIVATE);
        lang=prefs.getString("lang","tr");
        auto=prefs.getBoolean("auto",false);
        exporting=b==null?"":b.getString("export","");
        try {
            history=new JSONArray(prefs.getString("history","[]"));
            if(prefs.contains("peer")){
                peer=new JSONObject(prefs.getString("peer",""));
                sockets=pinned(peer.getString("pin"));
            }
            render();
        }catch(Exception e){error="storage";}
        web=new WebView(this);
        web.setBackgroundColor(0xff0b1120);
        web.setOnApplyWindowInsetsListener((v,w)->{
            v.setPadding(w.getSystemWindowInsetLeft(),w.getSystemWindowInsetTop(),
                w.getSystemWindowInsetRight(),w.getSystemWindowInsetBottom());
            return w.consumeSystemWindowInsets();
        });
        WebSettings settings=web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setBlockNetworkLoads(true);
        web.setWebViewClient(new WebViewClient(){
            @Override public boolean shouldOverrideUrlLoading(WebView w,WebResourceRequest r){return true;}
            @Override public WebResourceResponse shouldInterceptRequest(WebView w,WebResourceRequest r){
                String u=r.getUrl().toString();
                if(u.startsWith(ASSETS)){
                    String name=u.substring(ASSETS.length());
                    if(Arrays.asList("index.html","app.js","style.css","logo.svg").contains(name)){
                        String mime=name.endsWith("js")?"text/javascript":name.endsWith("css")?"text/css":
                            name.endsWith("svg")?"image/svg+xml":"text/html";
                        try{return new WebResourceResponse(mime,"UTF-8",getAssets().open(name));}
                        catch(IOException ignored){}
                    }
                }
                return new WebResourceResponse("text/plain","utf-8",null);
            }
        });
        web.addJavascriptInterface(new Bridge(),"Mobile");
        setContentView(web);
        web.loadUrl(ASSETS+"index.html");
    }
    @Override protected void onSaveInstanceState(Bundle b){b.putString("export",exporting);super.onSaveInstanceState(b);}
    private final Runnable poll=new Runnable(){
        public void run(){
            if(!active)return;
            if(!busy)submit(()->{if(peer!=null)refresh(false);});
            handler.postDelayed(this,10000);
        }
    };
    @Override protected void onResume(){super.onResume();active=true;handler.post(poll);}
    @Override protected void onPause(){active=false;handler.removeCallbacks(poll);super.onPause();}
    @Override protected void onDestroy(){
        worker.shutdownNow();
        if(current!=null)current.disconnect();
        web.destroy();super.onDestroy();
    }
    private void submit(Job job){
        if(worker.isShutdown())return;
        worker.execute(()->{
            busy=true;
            try{job.run();}
            catch(Exception e){
                if(e instanceof IOException)online=false;
                error="denied".equals(e.getMessage())?"denied":"failed";
            }finally{
                if(current!=null)current.disconnect();
                current=null;progress=null;busy=false;
                try{render();}catch(Exception ignored){}
            }
        });
    }
    private void render()throws Exception{
        JSONArray devices=new JSONArray(),live=new JSONArray(),rows=new JSONArray();
        if(peer!=null)devices.put(new JSONObject().put("id","pc").put("name",peer.getString("name")).put("online",online));
        if(progress!=null)live.put(progress);
        for(int i=0;i<files.length();i++){
            JSONObject row=files.getJSONObject(i);
            row.put("saved",stored(row.getString("rev")));
        }
        for(int i=0;i<Math.min(history.length(),500);i++)rows.put(history.get(i));
        view=new JSONObject().put("platform","android").put("name",Build.MODEL).put("lang",lang)
            .put("devices",devices).put("files",files).put("auto",auto).put("remoteAuto",remoteAuto)
            .put("history",rows).put("live",live).put("online",online).put("error",error).put("busy",busy).toString();
    }
    private File storedFile(String id)throws Exception{
        if(!id.matches("[a-f0-9]{64}"))throw new IOException();
        return new File(getFilesDir(),id);
    }
    private boolean stored(String id)throws Exception{return storedFile(id).isFile();}
    public final class Bridge {
        @JavascriptInterface public String state(){return view;}
        @JavascriptInterface public void action(String cmd,String value){
            if(cmd.equals("pair")){
                runOnUiThread(()->new IntentIntegrator(MainActivity.this).setDesiredBarcodeFormats(IntentIntegrator.QR_CODE)
                    .setBeepEnabled(false).setOrientationLocked(false).initiateScan());
                return;
            }
            if(cmd.equals("send")){
                runOnUiThread(()->startActivityForResult(new Intent(Intent.ACTION_OPEN_DOCUMENT)
                    .addCategory(Intent.CATEGORY_OPENABLE).setType("*/*"),OPEN));return;
            }
            if(cmd.equals("revoke")&&current!=null)current.disconnect();
            submit(()->{
                error="";
                switch(cmd){
                    case "join": pair(value);break;
                    case "lang": lang=value.equals("en")?"en":"tr";prefs.edit().putString("lang",lang).apply();break;
                    case "auto": auto="true".equals(value);prefs.edit().putBoolean("auto",auto).apply();break;
                    case "refresh": refresh(true);break;
                    case "revoke":
                        peer=null;online=false;auto=false;remoteAuto=false;files=new JSONArray();
                        prefs.edit().remove("peer").putBoolean("auto",false).apply();break;
                    case "get":
                        for(int i=0;i<files.length();i++)if(files.getJSONObject(i).getString("rev").equals(value)){
                            download(files.getJSONObject(i));break;
                        }
                        break;
                    case "restore":
                        for(int i=0;i<history.length();i++){
                            JSONObject row=history.getJSONObject(i);
                            if(value.equals(row.optString("id"))&&stored(value)){
                                exporting=value;
                                String name=row.getString("name");
                                runOnUiThread(()->startActivityForResult(new Intent(Intent.ACTION_CREATE_DOCUMENT)
                                    .addCategory(Intent.CATEGORY_OPENABLE).setType("application/octet-stream")
                                    .putExtra(Intent.EXTRA_TITLE,name),SAVE));
                                break;
                            }
                        }
                        break;
                }
            });
        }
    }
    @Override protected void onActivityResult(int request,int result,Intent intent){
        super.onActivityResult(request,result,intent);
        IntentResult scan=IntentIntegrator.parseActivityResult(request,result,intent);
        if(scan!=null){
            if(scan.getContents()!=null)submit(()->pair(scan.getContents()));
            return;
        }
        if(result!=RESULT_OK||intent==null||intent.getData()==null)return;
        Uri uri=intent.getData();
        if(request==OPEN)submit(()->upload(uri));
        if(request==SAVE){
            String id=exporting;
            submit(()->{
                try(InputStream in=new FileInputStream(storedFile(id));OutputStream out=getContentResolver().openOutputStream(uri,"wt")){
                    byte[] buf=new byte[65536];int n;
                    while((n=in.read(buf))!=-1)out.write(buf,0,n);
                    error="saved";
                }
            });
        }
    }
    static String hex(byte[] bytes){
        StringBuilder s=new StringBuilder();
        for(byte b:bytes)s.append(String.format(Locale.ROOT,"%02x",b&255));
        return s.toString();
    }
    static boolean matches(X509Certificate cert,String pin){
        try{return hex(MessageDigest.getInstance("SHA-256").digest(cert.getEncoded())).equals(pin);}
        catch(Exception e){return false;}
    }
    private static SSLSocketFactory pinned(String pin)throws Exception{
        SSLContext ctx=SSLContext.getInstance("TLS");
        ctx.init(null,new TrustManager[]{new X509TrustManager(){
            public X509Certificate[] getAcceptedIssuers(){return new X509Certificate[0];}
            public void checkClientTrusted(X509Certificate[] chain,String auth)throws CertificateException{throw new CertificateException();}
            public void checkServerTrusted(X509Certificate[] chain,String auth)throws CertificateException{
                if(chain==null||chain.length==0||!matches(chain[0],pin))throw new CertificateException();
                chain[0].checkValidity();
            }
        }},null);
        return ctx.getSocketFactory();
    }
    private HttpsURLConnection open(JSONObject pc,String path,String token,SSLSocketFactory factory)throws Exception{
        String pin=pc.getString("pin");
        HttpsURLConnection c=(HttpsURLConnection)new URL(pc.getString("url")+path).openConnection(Proxy.NO_PROXY);
        current=c;
        c.setInstanceFollowRedirects(false);c.setUseCaches(false);
        c.setSSLSocketFactory(factory);
        c.setHostnameVerifier((host,session)->{
            try{return matches((X509Certificate)session.getPeerCertificates()[0],pin);}
            catch(Exception e){return false;}
        });
        c.setConnectTimeout(5000);c.setReadTimeout(30000);
        c.setRequestProperty("Authorization","Bearer "+token);
        c.setRequestProperty("Accept-Encoding","identity");
        return c;
    }
    private HttpsURLConnection open(String route)throws Exception{
        return open(peer,route,peer.getString("token"),sockets);
    }
    private void check(HttpsURLConnection c)throws IOException{
        int status=c.getResponseCode();
        if(status<200||status>=300)throw new IOException(status==401||status==403?"denied":"http");
    }
    private JSONObject json(HttpsURLConnection c)throws Exception{
        try{
            check(c);
            try(InputStream in=c.getInputStream();ByteArrayOutputStream out=new ByteArrayOutputStream()){
                byte[] buffer=new byte[8192];int n;
                while((n=in.read(buffer))!=-1){
                    if(out.size()+n>1048576)throw new IOException();
                    out.write(buffer,0,n);
                }
                return new JSONObject(out.toString("UTF-8"));
            }
        }finally{c.disconnect();}
    }
    private void pair(String text)throws Exception{
        JSONObject invite=new JSONObject(text);
        String origin=invite.getString("url"),pin=invite.getString("pin"),code=invite.getString("code");
        if(!origin.matches("https://[0-9]{1,3}(\\.[0-9]{1,3}){3}:49162")||
            !InetAddress.getByName(new URL(origin).getHost()).isSiteLocalAddress()||
            !pin.matches("[a-f0-9]{64}")||!code.matches("[a-f0-9]{64}"))throw new IOException("denied");
        SSLSocketFactory factory=pinned(pin);
        HttpsURLConnection c=open(invite,"/pair",code,factory);
        c.setRequestMethod("POST");
        c.setRequestProperty("X-Device",encode(Build.MODEL));
        c.setDoOutput(true);c.setFixedLengthStreamingMode(0);c.getOutputStream().close();
        JSONObject result=json(c);
        peer=new JSONObject().put("url",origin).put("pin",pin).put("token",result.getString("token")).put("name",result.getString("name"));
        sockets=factory;auto=false;files=new JSONArray();error="";
        prefs.edit().putString("peer",peer.toString()).putBoolean("auto",false).commit();
        refresh(false);
    }
    private void refresh(boolean manual)throws Exception{
        JSONObject res=json(open("/files"));
        files=res.getJSONArray("files");remoteAuto=res.getBoolean("auto");online=true;
        if("denied".equals(error))error="";
        render();
        if(manual||(auto&&remoteAuto)){
            for(int i=0;i<files.length()&&active&&!Thread.currentThread().isInterrupted();i++){
                JSONObject item=files.getJSONObject(i);
                if(!stored(item.getString("rev")))download(item);
            }
        }
    }
    private void record(JSONObject row)throws Exception{
        JSONArray next=new JSONArray();
        next.put(row.put("time",System.currentTimeMillis()).put("peer",peer.getString("name")));
        for(int i=0;i<history.length();i++)next.put(history.get(i));
        if(!prefs.edit().putString("history",next.toString()).commit())throw new IOException();
        history=next;
    }
    private long transfer(InputStream in,OutputStream out,String name,long size,String dir)throws Exception{
        long start=SystemClock.elapsedRealtime(),last=0,bytes=0,speed=0;
        byte[] buf=new byte[65536];int n;
        progress=new JSONObject().put("dir",dir).put("name",name).put("size",size);
        while((n=in.read(buf))!=-1){
            bytes+=n;
            if(bytes>size||Thread.currentThread().isInterrupted())throw new IOException();
            out.write(buf,0,n);
            long now=SystemClock.elapsedRealtime();
            speed=bytes*1000/Math.max(1,now-start);
            if(now-last>350){
                progress.put("bytes",bytes).put("speed",speed);render();last=now;
            }
        }
        if(bytes!=size)throw new IOException();
        progress=null;
        return speed;
    }
    private void download(JSONObject row)throws Exception{
        String id=row.getString("rev"),name=row.getString("name");
        long size=row.getLong("size");
        File target=storedFile(id),tmp=new File(getFilesDir(),id+".part");
        if(target.exists())return;
        if(size<0||size>LIMIT||getFilesDir().getUsableSpace()<size+67108864)throw new IOException();
        HttpsURLConnection c=open("/file/"+id);
        try{
            check(c);
            long speed;
            try(InputStream in=c.getInputStream();OutputStream out=new FileOutputStream(tmp)){
                speed=transfer(in,out,name,size,"in");
            }
            if(!tmp.renameTo(target))throw new IOException();
            try{record(new JSONObject().put("id",id).put("name",name).put("size",size).put("dir","in").put("speed",speed));}
            catch(Exception e){target.delete();throw e;}
            online=true;error="";
        }finally{tmp.delete();c.disconnect();}
    }
    private static String encode(String s)throws Exception{return URLEncoder.encode(s,"UTF-8").replace("+","%20");}
    private void upload(Uri uri)throws Exception{
        String name;long size;
        try(Cursor cursor=getContentResolver().query(uri,new String[]{OpenableColumns.DISPLAY_NAME,OpenableColumns.SIZE},null,null,null)){
            if(cursor==null||!cursor.moveToFirst()||cursor.isNull(1))throw new IOException();
            name=cursor.getString(0);size=cursor.getLong(1);
        }
        if(size<0||size>LIMIT)throw new IOException();
        HttpsURLConnection c=open("/upload");
        try{
            c.setRequestMethod("POST");c.setDoOutput(true);
            c.setRequestProperty("X-Name",encode(name));
            c.setFixedLengthStreamingMode(size);
            long speed;
            try(InputStream in=getContentResolver().openInputStream(uri);OutputStream out=c.getOutputStream()){
                speed=transfer(in,out,name,size,"out");
            }
            check(c);
            record(new JSONObject().put("name",name).put("size",size).put("speed",speed).put("dir","out"));
            error="sent";online=true;
        }finally{c.disconnect();}
    }
}
