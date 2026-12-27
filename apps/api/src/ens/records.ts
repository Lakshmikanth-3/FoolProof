/** Reading ENS records from each name's own resolver, and sending record writes. */
import { decodeFunctionResult, encodeFunctionData, namehash, parseAbi, type Address, type Hex } from "viem";
import { dnsEncode, ens, ensPublic, etherscanTx, parentRegistry, registryAbi, resolverAbi, sendFrom, type EnsRole } from "./chain.js";

const resolveAbi = parseAbi(["function resolve(bytes name, bytes data) view returns (bytes)"]);
const textAbi = parseAbi(["function text(bytes32 node, string key) view returns (string)"]);
const dataAbi = parseAbi(["function data(bytes32 node, string key) view returns (bytes)"]);

/**
 * The resolver of a name, found by walking the registries from ens.contracts.ethRegistry. The Universal Resolver is not used:
 * ENS moved it to a new Sepolia registry where our names do not exist, and where anyone could register the parent name.
 */
export async function resolverOf(name: string): Promise<Address> {
  const label = name.endsWith(`.${ens.parent}.eth`) ? name.slice(0, -`.${ens.parent}.eth`.length) : "";
  if (!label || label.includes(".")) throw new Error(`${name} is not a name directly under ${ens.parent}.eth`);
  const r = (await ensPublic().readContract({ address: await parentRegistry(), abi: registryAbi, functionName: "getResolver", args: [label] } as never)) as Address;
  if (/^0x0{40}$/.test(r)) throw new Error(`${name} has no resolver`);
  return r;
}

async function resolveRaw(name: string, calldata: Hex): Promise<Hex> {
  // cast: the typed overload set differs between local and Vercel's type check
  return (await ensPublic().readContract({ address: await resolverOf(name), abi: resolveAbi, functionName: "resolve", args: [dnsEncode(name), calldata] } as never)) as Hex;
}

export async function readText(name: string, key: string): Promise<string> {
  const out = await resolveRaw(name, encodeFunctionData({ abi: textAbi, functionName: "text", args: [namehash(name), key] }));
  return decodeFunctionResult({ abi: textAbi, functionName: "text", data: out }) as string;
}
export async function readData(name: string, key: string): Promise<Hex> {
  const out = await resolveRaw(name, encodeFunctionData({ abi: dataAbi, functionName: "data", args: [namehash(name), key] }));
  return decodeFunctionResult({ abi: dataAbi, functionName: "data", data: out }) as Hex;
}
export const setTextCall = (name: string, key: string, value: string): Hex => encodeFunctionData({ abi: resolverAbi, functionName: "setText", args: [dnsEncode(name), key, value] });
export const setDataCall = (name: string, key: string, value: Hex): Hex => encodeFunctionData({ abi: resolverAbi, functionName: "setData", args: [dnsEncode(name), key, value] });

/** Sends calldata to a resolver as `role`. With expectRevert the call is sent with fixed gas so it reverts on-chain and leaves a tx id. */
export async function sendResolver(role: EnsRole, resolver: Address, data: Hex, expectRevert = false): Promise<{ hash: Hex; status: "success" | "reverted"; url: string }> {
  const hash = await sendFrom(role, resolver, data, expectRevert ? 400_000n : undefined);
  const receipt = await ensPublic().waitForTransactionReceipt({ hash });
  if (receipt.status === "success" === expectRevert) throw new Error(`resolver call as ${role} ${expectRevert ? "should have reverted but succeeded" : "reverted"}: ${etherscanTx(hash)}`);
  return { hash, status: receipt.status, url: etherscanTx(hash) };
}

export const multicallData = (calls: Hex[]): Hex => encodeFunctionData({ abi: resolverAbi, functionName: "multicall", args: [calls] });
