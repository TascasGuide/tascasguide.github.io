import { render } from "preact";
import "maplibre-gl/dist/maplibre-gl.css";
import "./styles/fonts.css";
import "./styles/app.css";
import { startOffline } from "./state/install.ts";
import { App } from "./ui/App.tsx";

const root = document.getElementById("app");
if (root) render(<App />, root);

// Offline support needs a real web address: there are no service workers on file://.
if ("serviceWorker" in navigator && window.location.protocol.startsWith("http")) startOffline();
