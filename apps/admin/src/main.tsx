import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { PreferencesProvider } from "@wwa/ui";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { Backoffice } from "./backoffice.tsx";
import "./styles.css";

const queryClient = new QueryClient();
const root = document.getElementById("root");
if (!root) throw new Error("elemento #root ausente no index.html");

createRoot(root).render(
  <StrictMode>
    <PreferencesProvider>
      <QueryClientProvider client={queryClient}>
        <Backoffice />
      </QueryClientProvider>
    </PreferencesProvider>
  </StrictMode>,
);
