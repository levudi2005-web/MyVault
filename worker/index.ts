import { createApp } from './app'

const app = createApp()

export { app }

export default {
  fetch: app.fetch,
}
