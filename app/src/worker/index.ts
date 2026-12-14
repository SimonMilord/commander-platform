import type { AppEnv } from "./env.js";
import { app } from "./app.js";

export default {
  fetch: app.fetch,
} satisfies ExportedHandler<AppEnv["Bindings"]>;

export { GameRoom } from "./game-room.js";
