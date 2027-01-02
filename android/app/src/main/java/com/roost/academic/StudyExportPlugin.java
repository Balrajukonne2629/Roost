package com.roost.academic;

import android.app.Activity;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.MediaStore;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.IOException;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;

@CapacitorPlugin(name = "StudyExport")
public class StudyExportPlugin extends Plugin {
    private static final String NAME = "roost-study-history.csv";

    @PluginMethod
    public void save(PluginCall call) {
        if (call.getString("csv") == null) {
            call.reject("No study history supplied");
            return;
        }
        if (Build.VERSION.SDK_INT < 29) {
            Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT)
                .addCategory(Intent.CATEGORY_OPENABLE).setType("text/csv")
                .putExtra(Intent.EXTRA_TITLE, NAME);
            startActivityForResult(call, intent, "documentChosen");
        } else {
            execute(() -> write(call, null));
        }
    }

    @ActivityCallback
    private void documentChosen(PluginCall call, ActivityResult result) {
        if (call == null) return;
        Uri uri = result.getData() == null ? null : result.getData().getData();
        if (result.getResultCode() != Activity.RESULT_OK || uri == null) {
            call.resolve(new JSObject().put("cancelled", true));
            return;
        }
        execute(() -> write(call, uri));
    }

    private void write(PluginCall call, Uri destination) {
        ContentResolver resolver = getContext().getContentResolver();
        Uri file = destination;
        try {
            ContentValues values = new ContentValues();
            if (Build.VERSION.SDK_INT >= 29 && file == null) {
                values.put(MediaStore.MediaColumns.DISPLAY_NAME, NAME);
                values.put(MediaStore.MediaColumns.MIME_TYPE, "text/csv");
                values.put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS);
                values.put(MediaStore.MediaColumns.IS_PENDING, 1);
                file = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
            }
            if (file == null) throw new IOException();
            try (OutputStream out = resolver.openOutputStream(file, "wt")) {
                if (out == null) throw new IOException();
                out.write(call.getString("csv").getBytes(StandardCharsets.UTF_8));
            }
            if (Build.VERSION.SDK_INT >= 29 && destination == null) {
                values.clear();
                values.put(MediaStore.MediaColumns.IS_PENDING, 0);
                if (resolver.update(file, values, null, null) != 1) throw new IOException();
            }
            call.resolve(new JSObject().put("downloads", destination == null));
        } catch (IOException | RuntimeException error) {
            if (destination == null && file != null) {
                try { resolver.delete(file, null, null); } catch (RuntimeException ignored) {}
            }
            call.reject("Could not save the CSV. Check available storage and try again.");
        }
    }
}
