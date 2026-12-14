import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { initMonitoring } from "./lib/monitoring";
import "./index.css";

const root = document.getElementById("root");
if (!root) throw new Error("#root missing from index.html");
createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

// Off unless the Worker has SENTRY_DSN; never blocks rendering.
void initMonitoring();

// TEST A: deliberate type error to prove CI blocks it. Do not merge.
export const ciTypeErrorProbe: number = "not a number";
