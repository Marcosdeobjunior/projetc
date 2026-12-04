import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { installWheelScroll } from "./ui/common/wheelScroll";
import "./styles/fonts.css";
import "./styles/app.css";

installWheelScroll();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
