import { createBotServer } from "./server.ts";
import { RelayState } from "./state.ts";

const { RELAY_KEY = "", HOST = "127.0.0.1", PORT = "8790" } = process.env;
if (RELAY_KEY.length < 24) {
  console.error("Set RELAY_KEY in .env to a secret of at least 24 characters. See .env.example.");
  process.exit(1);
}
createBotServer(new RelayState(), RELAY_KEY).listen(Number(PORT), HOST, () => {
  console.log(`Listening on http://${HOST}:${PORT}`);
});
