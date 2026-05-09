import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import { TooltipProvider } from "@/components/ui/tooltip";
import "./styles/base.css";
import "./styles/repo-compare.css";
import "./styles/file-tree.css";
import "./styles/inspector.css";
import "./styles/prompt-bar.css";
import "./styles/settings.css";
import "./styles/prompt.css";
import "./styles/responsive.css";

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    <TooltipProvider>
      <App />
    </TooltipProvider>
  </React.StrictMode>,
);
