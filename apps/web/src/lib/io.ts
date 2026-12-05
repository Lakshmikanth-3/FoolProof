import { realIO as sharedRealIO } from "@foolproof/shared";
import { API_URL } from "./api";

export { MIRROR, BASE_RPC } from "@foolproof/shared";
export const realIO = (contracts: { vault: string }) => sharedRealIO(API_URL, contracts);
