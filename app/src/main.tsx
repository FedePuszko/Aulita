import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { ProveedorSesion } from "./sesion";
import "./estilos.css";

createRoot(document.getElementById("raiz")!).render(
  <StrictMode><ProveedorSesion><App /></ProveedorSesion></StrictMode>,
);
