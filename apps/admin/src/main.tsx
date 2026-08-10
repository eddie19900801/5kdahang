import { lazy, StrictMode, Suspense } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Route, Routes } from "react-router-dom";
import "@/index.css";

const AdminPage = lazy(() => import("@/pages/admin/page"));
const IconDetailPage = lazy(() => import("@/pages/admin/icon-detail-page"));
const loading = <div className="min-h-screen grid place-items-center bg-black text-white">正在加载后台...</div>;

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <BrowserRouter basename="/dhang">
      <Suspense fallback={loading}>
        <Routes>
          <Route path="/admin/" element={<AdminPage />} />
          <Route path="/admin/icon-detail/:linkId" element={<IconDetailPage />} />
          <Route path="*" element={<AdminPage />} />
        </Routes>
      </Suspense>
    </BrowserRouter>
  </StrictMode>,
);
