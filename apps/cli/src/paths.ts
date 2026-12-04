/** Where the player's local files live. Everything is under ~/.foolproof (override with FOOLPROOF_HOME). */
import os from "node:os";
import path from "node:path";

export const HOME_DIR = process.env.FOOLPROOF_HOME ?? path.join(os.homedir(), ".foolproof");
export const API_URL = (process.env.FOOLPROOF_API ?? "https://foolproof-api.vercel.app").replace(/\/$/, "");
export const files = {
  wallet: path.join(HOME_DIR, "wallet.json"), // account ids and private keys, mode 0600, never printed
  state: path.join(HOME_DIR, "state.json"), // written by the plugin hooks: is Claude thinking
  session: path.join(HOME_DIR, "session.json"), // written by the client: tries, spent, won in this session
  cache: path.join(HOME_DIR, "cache.json"), // public data for the status line
  config: path.join(HOME_DIR, "config.json"),
};
