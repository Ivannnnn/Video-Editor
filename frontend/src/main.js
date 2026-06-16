import { mount } from "svelte"
import "./app.css"
import App from "./App.svelte"

async function initApp() {
  const neutralino = globalThis.Neutralino

  if (neutralino) {
    await neutralino.init()

    neutralino.events.on("windowClose", () => {
      neutralino.app.exit()
    })
  }

  return mount(App, {
    target: document.getElementById("app"),
  })
}

initApp()