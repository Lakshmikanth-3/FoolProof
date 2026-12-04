/** Reading ENS records through the Universal Resolver, and sending record writes. */
import { decodeFunctionResult, encodeFunctionData, namehash, parseAbi, type Address, type Hex } from "viem";
import { dnsEncode, ens, ensPublic, ensWallet, etherscanTx, resolverAbi, type EnsRole, ensAccount } from "./chain.js";

const universalAbi = parseAbi(["function resolve(bytes name, bytes data) view returns (bytes, address)"]);
const textAbi = parseAbi(["function text(bytes32 node, string key) view returns (string)"]);
const dataAbi = parseAbi(["function data(bytes32 node, string key) view returns (bytes)"]);

async function resolveRaw(name: string, calldata: Hex): Promise<{ out: Hex; resolver: Address }> {
  // cast: the typed overload set differs between local and Vercel's type check
  const [out, resolver] = (await ensPublic().readContract({ address: ens.contracts.universalResolver, abi: universalAbi, functionName: "resolve", args: [dnsEncode(name), calldata] } as never)) as readonly [Hex, Address];
  return { out, resolver };
}

export async function readText(name: string, key: string): Promise<string> {
  const { out } = await resolveRaw(name, encodeFunctionData({ abi: textAbi, functionName: "text", args: [namehash(name), key] }));
  return decodeFunctionResult({ abi: textAbi, functionName: "text", data: out });
}
export async function readData(name: string, key: string): Promise<Hex> {
  const { out } = await resolveRaw(name, encodeFunctionData({ abi: dataAbi, functionName: "data", args: [namehash(name), key] }));
  return decodeFunctionResult({ abi: dataAbi, functionName: "data", data: out });
}
/** The resolver the Universal Resolver finds for a name (the per-agent PermissionedResolver). */
export async function resolverOf(name: string): Promise<Address> {
  return (await resolveRaw(name, encodeFunctionData({ abi: textAbi, functionName: "text", args: [namehash(name), "description"] }))).resolver;
}

export const setTextCall = (name: string, key: string, value: string): Hex => encodeFunctionData({ abi: resolverAbi, functionName: "setText", args: [dnsEncode(name), key, value] });
export const setDataCall = (name: string, key: string, value: Hex): Hex => encodeFunctionData({ abi: resolverAbi, functionName: "setData", args: [dnsEncode(name), key, value] });

/** Sends calldata to a resolver as `role`. With expectRevert the call is sent with fixed gas so it reverts on-chain and leaves a tx id. */
export async function sendResolver(role: EnsRole, resolver: Address, data: Hex, expectRevert = false): Promise<{ hash: Hex; status: "success" | "reverted"; url: string }> {
  const hash = await ensWallet(role).sendTransaction({ account: ensAccount(role), chain: null, to: resolver, data, ...(expectRevert ? { gas: 400_000n } : {}) });
  const receipt = await ensPublic().waitForTransactionReceipt({ hash });
  if (receipt.status === "success" === expectRevert) throw new Error(`resolver call as ${role} ${expectRevert ? "should have reverted but succeeded" : "reverted"}: ${etherscanTx(hash)}`);
  return { hash, status: receipt.status, url: etherscanTx(hash) };
}

export const multicallData = (calls: Hex[]): Hex => encodeFunctionData({ abi: resolverAbi, functionName: "multicall", args: [calls] });
