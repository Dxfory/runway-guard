import { createHash } from "node:crypto";
import { ed25519 } from "@noble/curves/ed25519";
import { base58Decode, base58Encode } from "./base58.ts";

export function isOnCurve(bytes: Uint8Array): boolean {
  try {
    ed25519.ExtendedPoint.fromHex(bytes);
    return true;
  } catch {
    return false;
  }
}

/** Solana createProgramAddress. Returns null when the hash lands on the curve. */
export function createProgramAddress(seeds: Uint8Array[], programId: Uint8Array): Uint8Array | null {
  const hash = createHash("sha256");
  for (const seed of seeds) {
    if (seed.length > 32) return null;
    hash.update(seed);
  }
  hash.update(programId);
  hash.update("ProgramDerivedAddress");
  const out = new Uint8Array(hash.digest());
  if (isOnCurve(out)) return null;
  return out;
}

/** Canonical bump, searched from 255 down to 1, matching web3.js. */
export function findProgramAddress(seeds: Uint8Array[], programId: Uint8Array): { address: Uint8Array; bump: number } | null {
  for (let bump = 255; bump >= 1; bump -= 1) {
    const address = createProgramAddress([...seeds, Uint8Array.of(bump)], programId);
    if (address) return { address, bump };
  }
  return null;
}

export function findProgramAddressBase58(seeds: Uint8Array[], programIdBase58: string): { address: string; bump: number } | null {
  const programId = base58Decode(programIdBase58);
  if (!programId || programId.length !== 32) return null;
  const found = findProgramAddress(seeds, programId);
  if (!found) return null;
  return { address: base58Encode(found.address), bump: found.bump };
}
