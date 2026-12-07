import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "@/index.css";
import Home from "@/pages/home/page";
import Landing91mf from "@/pages/landing/91mf";
import LandingVlog from "@/pages/landing/vlog";
import NotFound from "@/pages/NotFound";

const vlogHost = location.hostname.toLowerCase() === "daohang2.wflhc.cn";
const page = vlogHost || location.pathname === "/app/pjvlog" || location.pathname === "/app/pjvlog/"
  ? <LandingVlog />
  : location.pathname === "/"
  ? <Home />
  : location.pathname === "/app/91mf" || location.pathname === "/app/91mf/"
    ? <Landing91mf />
    : <NotFound />;

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    {page}
  </StrictMode>,
);
