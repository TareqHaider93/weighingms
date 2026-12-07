import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

import "./styles/app.css";
import { App } from "./App";
import { BatchQueueScreen } from "./features/batch-queue/BatchQueueScreen";
import { CompletionScreen } from "./features/completion/CompletionScreen";
import { SupervisorScreen } from "./features/supervisor/SupervisorScreen";
import { WeighingRoute } from "./features/weighing/WeighingRoute";

const root = document.getElementById("root");
if (!root) {
  throw new Error("Missing #root element");
}

/**
 * The station's screens.
 *
 * The batch queue is the screen the operator arrives at, the weighing screen is the one the queue
 * hands over to, and the completion screen is the one the operator finishes on — and the one a
 * finished batch is opened in for a review.
 *
 * **The review opens the same screen.** The completion screen reads the batch it is showing from
 * the session, exactly as the header does, so a review is the completion view with a batch id in
 * it and nothing else changed. That is what "reuses the completion view" means: there is one view,
 * and the review is a use of it.
 *
 * The weighing screen is another bolt's work, so its entry is here and the screen itself lands with
 * that bolt — the routing does not change when it does.
 *
 * The supervisor screen is a **route like any other**: it is offered by name, and the screen
 * itself decides who may be shown it — by reading the role the session already holds. The route
 * table carries no roles and the app holds no second auth mechanism.
 */
createRoot(root).render(
  <StrictMode>
    <App
      initialScreen="queue"
      routes={{
        queue: <BatchQueueScreen />,
        weigh: <WeighingRoute />,
        completion: <CompletionScreen />,
        supervisor: <SupervisorScreen />,
      }}
    />
  </StrictMode>,
);
