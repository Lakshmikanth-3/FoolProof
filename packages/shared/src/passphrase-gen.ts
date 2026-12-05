/**
 * Server-side passphrase generation with the EFF wordlist. Kept out of the package index so the 7,772-word list is never
 * pulled into the web bundle: import it from "@foolproof/shared/passphrase-gen".
 */
import { generatePassphrase } from "./passphrase.js";
import { WORDLIST } from "./wordlist.js";

export { WORDLIST };
export const newPassphrase = (): string => generatePassphrase(WORDLIST);
