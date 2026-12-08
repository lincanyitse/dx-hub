import { BrowserRouter, Route, Routes } from "react-router";

import { Shell } from "~/components/shell";
import { Dashboard } from "~/pages/dashboard";
import { NotFound } from "~/pages/not-found";

export function App() {
  return (
    <BrowserRouter basename="/admin">
      <Routes>
        <Route element={<Shell />}>
          <Route index element={<Dashboard />} />
          <Route path="*" element={<NotFound />} />
        </Route>
      </Routes>
    </BrowserRouter>
  );
}
