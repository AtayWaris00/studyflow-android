package com.studyflow.app;

import android.os.Bundle;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        // Apply edge-to-edge before the bridge creates its window/content so
        // system bars are dark from the first frame (no light flash).
        EdgeToEdge.enable(this);
        super.onCreate(savedInstanceState);
    }
}
