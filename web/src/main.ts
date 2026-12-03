// Jungle Box. Entry point.
import { App } from "./app";

declare global {
  interface Window {
    /** A handle for debugging and automated checks. */
    __jb?: App;
  }
}

const app = new App();
window.__jb = app;
void app.boot();
