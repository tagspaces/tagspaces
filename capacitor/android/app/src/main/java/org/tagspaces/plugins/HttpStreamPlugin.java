package org.tagspaces.plugins;

import android.util.Base64;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.Iterator;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * HTTP client that streams the response body to the web layer while it arrives.
 * Used for AI servers in the local network (Ollama, LM Studio, ...), which the
 * WebView's fetch() can't reach: http:// is mixed content on the
 * https://localhost page. CapacitorHttp buffers the whole response, so it can't
 * show live chat answers or download progress.
 *
 * request() keeps its callback alive and emits {type:'response'}, any number of
 * {type:'data'} (base64) and a final {type:'end'}, or rejects.
 */
@CapacitorPlugin(name = "HttpStream")
public class HttpStreamPlugin extends Plugin {

    private static final int CONNECT_TIMEOUT_MS = 15000;

    private static class Task {
        volatile boolean cancelled = false;
        volatile HttpURLConnection connection;

        void cancel() {
            cancelled = true;
            HttpURLConnection current = connection;
            if (current != null) {
                current.disconnect();
            }
        }
    }

    private final ExecutorService executor = Executors.newCachedThreadPool();
    private final Map<String, Task> tasks = new ConcurrentHashMap<>();

    @PluginMethod(returnType = PluginMethod.RETURN_CALLBACK)
    public void request(PluginCall call) {
        String id = call.getString("id");
        String url = call.getString("url");
        if (id == null || url == null || !url.matches("(?i)^https?://.*")) {
            call.reject("id and an http(s) url are required");
            return;
        }
        call.setKeepAlive(true);
        Task task = new Task();
        tasks.put(id, task);
        executor.execute(() -> run(call, task, id, url));
    }

    @PluginMethod
    public void cancel(PluginCall call) {
        String id = call.getString("id");
        Task task = id != null ? tasks.get(id) : null;
        if (task != null) {
            // disconnect() may touch the socket, keep it off the plugin thread
            executor.execute(task::cancel);
        }
        call.resolve();
    }

    private void run(PluginCall call, Task task, String id, String url) {
        HttpURLConnection connection = null;
        try {
            connection = (HttpURLConnection) new URL(url).openConnection();
            task.connection = connection;
            connection.setRequestMethod(call.getString("method", "GET"));
            // checkNativeHttpUrl allows http:// only in the local network, a redirect could leave it
            connection.setInstanceFollowRedirects("https".equalsIgnoreCase(connection.getURL().getProtocol()));
            connection.setConnectTimeout(CONNECT_TIMEOUT_MS);
            connection.setReadTimeout(call.getInt("timeout", 60000));
            connection.setUseCaches(false);
            JSObject headers = call.getObject("headers", new JSObject());
            for (Iterator<String> it = headers.keys(); it.hasNext(); ) {
                String name = it.next();
                connection.setRequestProperty(name, headers.getString(name));
            }
            String body = call.getString("body");
            if (body != null) {
                byte[] bytes = body.getBytes(StandardCharsets.UTF_8);
                connection.setDoOutput(true);
                connection.setFixedLengthStreamingMode(bytes.length);
                try (OutputStream out = connection.getOutputStream()) {
                    out.write(bytes);
                }
            }

            int status = connection.getResponseCode();
            JSObject responseHeaders = new JSObject();
            for (Map.Entry<String, List<String>> header : connection.getHeaderFields().entrySet()) {
                // the status line is listed under a null key
                if (header.getKey() != null) {
                    responseHeaders.put(header.getKey(), String.join(", ", header.getValue()));
                }
            }
            JSObject response = new JSObject();
            response.put("type", "response");
            response.put("status", status);
            response.put("headers", responseHeaders);
            emit(call, task, response);

            InputStream stream = status >= 400 ? connection.getErrorStream() : connection.getInputStream();
            if (stream != null) {
                try (InputStream in = stream) {
                    byte[] buffer = new byte[16 * 1024];
                    int count;
                    // read() returns what is available, it doesn't wait for a full buffer
                    while (!task.cancelled && (count = in.read(buffer)) != -1) {
                        JSObject data = new JSObject();
                        data.put("type", "data");
                        data.put("data", Base64.encodeToString(buffer, 0, count, Base64.NO_WRAP));
                        emit(call, task, data);
                    }
                }
            }
            JSObject end = new JSObject();
            end.put("type", "end");
            // last event: lets the web layer drop its callback
            call.setKeepAlive(false);
            call.resolve(end);
        } catch (IOException | RuntimeException e) {
            // a cancelled request ends here too; the web layer already moved on
            call.setKeepAlive(false);
            call.reject(e.getMessage() != null ? e.getMessage() : e.toString());
        } finally {
            tasks.remove(id);
            if (connection != null) {
                connection.disconnect();
            }
            call.release(getBridge());
        }
    }

    private void emit(PluginCall call, Task task, JSObject event) {
        if (!task.cancelled) {
            call.resolve(event);
        }
    }

    @Override
    protected void handleOnDestroy() {
        for (Task task : tasks.values()) {
            executor.execute(task::cancel);
        }
        executor.shutdown();
        super.handleOnDestroy();
    }
}
