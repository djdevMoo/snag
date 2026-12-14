import "@fontsource/source-serif-4/400.css";
import "@fontsource/source-serif-4/500.css";
import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import { useStore } from "./lib/store";
import "./styles.css";

// Lets automated UI tests drive the queue during development. Not in release builds.
if (import.meta.env.DEV) (window as unknown as { __snag: typeof useStore }).__snag = useStore;

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
