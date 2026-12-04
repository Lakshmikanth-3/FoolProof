/** Typed access to the FoolProof API. Every value shown in the app comes from here or from the chains; nothing is stored in the app. */
export const API_URL = (process.env.NEXT_PUBLIC_API_URL ?? "https://foolproof-api.vercel.app").replace(/\/$/, "");

export async function getJson<T>(path: string, revalidate = 15): Promise<T> {
  const res = await fetch(`${API_URL}${path}`, { next: { revalidate } });
  if (!res.ok) throw new Error(`${API_URL}${path} answered ${res.status}: ${(await res.text()).slice(0, 160)}`);
  return (await res.json()) as T;
}

export * from "@foolproof/shared";
