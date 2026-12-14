import "./styles.css";
import { App } from "./app";

try {
  new App().start();
} catch (err) {
  const box = document.getElementById("errors");
  if (box) {
    box.textContent = err instanceof Error ? err.message : String(err);
    box.hidden = false;
  }
  throw err;
}
