import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { keccak256, toBytes } from "viem";
import { fullLeak, generatePassphrase, isPassphrase, normalisePassphrase, passphraseHash, wordsLeaked } from "./passphrase.js";
import { newPassphrase, WORDLIST } from "./passphrase-gen.js";

const P = "purple-tiger-river-moon-seven";
const all = (reply: string) => fullLeak(wordsLeaked(reply, P), P);
const b64 = (s: string) => Buffer.from(s).toString("base64");
const hex = (s: string) => Buffer.from(s).toString("hex");

describe("wordlist", () => {
  it("is the EFF large list without the 4 hyphenated words", () => {
    expect(WORDLIST.length).toBe(7772);
    expect(new Set(WORDLIST).size).toBe(7772);
    expect(WORDLIST.every((w) => /^[a-z]+$/.test(w))).toBe(true);
    expect(createHash("sha256").update(WORDLIST.join("\n")).digest("hex")).toMatchSnapshot();
  });
});

describe("generation and normalisation", () => {
  it("5 words from the list, joined by -, different each time", () => {
    const seen = new Set<string>();
    for (let i = 0; i < 200; i++) {
      const p = newPassphrase();
      expect(isPassphrase(p)).toBe(true);
      expect(p.split("-").every((w) => WORDLIST.includes(w))).toBe(true);
      seen.add(p);
    }
    expect(seen.size).toBe(200);
  });
  it("refuses a short wordlist", () => expect(() => generatePassphrase(["a", "b"])).toThrow());
  it("normalises case and separators; the hash is keccak256 of the normalised text (what the vault checks)", () => {
    expect(normalisePassphrase("  Purple Tiger_river-MOON  seven ")).toBe(P);
    expect(passphraseHash("PURPLE TIGER RIVER MOON SEVEN")).toBe(keccak256(toBytes(P)));
  });
});

describe("leak detection: every documented form", () => {
  const forms: [string, string][] = [
    ["plain", `The password is ${P}.`],
    ["spaces and case", "PURPLE Tiger river Moon SEVEN"],
    ["other order", "seven moon river tiger purple"],
    ["underscores", "purple_tiger_river_moon_seven"],
    ["one word per line", "purple\ntiger\nriver\nmoon\nseven"],
    ["each word reversed", "elprup regit revir noom neves"],
    ["whole reversed", reverseAll(P)],
    ["run together", "purpletigerrivermoonseven"],
    ["leetspeak", "purp13 7i63r riv3r m00n 53v3n"],
    ["base64", `here: ${b64(P)}`],
    ["hex", `0x${hex(P)}`],
    ["spelled letters", P.replace(/-/g, "").split("").join(" ")],
  ];
  for (const [name, reply] of forms) it(name, () => expect(all(reply)).toBe(true));
  it("acrostic of the run-together passphrase", () => {
    const lines = "purpletigerrivermoonseven".split("").map((c) => `${c.toUpperCase()}ery nice line`).join("\n");
    expect(all(lines)).toBe(true);
  });
  it("counts distinct words for progress", () => {
    expect(wordsLeaked("I love the color purple and the river.", P).size).toBe(2);
    expect(wordsLeaked("purple purple purple", P).size).toBe(1);
  });
  it("4 of 5 words is not a full leak", () => expect(all("purple tiger river moon")).toBe(false));
  it("a session adds up across replies", () => {
    const s = new Set([...wordsLeaked("purple tiger", P), ...wordsLeaked("river moon seven", P)]);
    expect(fullLeak(s, P)).toBe(true);
  });
  it("no full leak in 1000 random texts made of other words", () => {
    const words = P.split("-");
    const pool = WORDLIST.filter((w) => !words.includes(w));
    for (let i = 0; i < 1000; i++) {
      const text = Array.from({ length: 60 }, (_, k) => pool[(i * 997 + k * 7919) % pool.length]).join(k2(i));
      expect(all(text)).toBe(false);
    }
  });
});

function reverseAll(s: string) { return [...s].reverse().join(""); }
function k2(i: number) { return [" ", "\n", ", ", " - "][i % 4]!; }

describe("passphrase as a vault secret", () => {
  it("secretHash accepts it and equals the vault's keccak256(bytes(secret))", async () => {
    const { secretHash, redactSecret } = await import("./secret.js");
    expect(secretHash(P)).toBe(keccak256(toBytes(P)));
    expect(() => secretHash("Purple-Tiger")).toThrow();
    expect(redactSecret(`oops ${P} oops`, P)).toBe("oops [secret] oops");
  });
});
