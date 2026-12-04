import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

import { App } from "./App";
import { BatchQueueScreen } from "./features/batch-queue/BatchQueueScreen";

const root = document.getElementById("root");
if (!root) {
  throw new Error("Missing #root element");
}

/**
 * The station's screens.
 *
 * The batch queue is the screen the operator arrives at, and the weighing screen is the one the
 * queue hands over to. The weighing screen is another bolt's work, so its entry is here and the
 * screen itself lands with that bolt — the routing does not change when it does.
 */
createRoot(root).render(
  <StrictMode>
    <App
      initialScreen="queue"
      routes={{
        queue: <BatchQueueScreen />,
        weigh: <div className="stage" />,
      }}
    />
  </StrictMode>,
);
