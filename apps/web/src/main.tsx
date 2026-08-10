import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "@/index.css";
import Home from "@/pages/home/page";
import NotFound from "@/pages/NotFound";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    {location.pathname === "/" ? <Home /> : <NotFound />}
  </StrictMode>,
);
