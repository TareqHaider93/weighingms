import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";

const PREFIX = "scrypt";
const KEY_LENGTH = 32;
const SALT_LENGTH = 16;
const BLOCK_SIZE = 8;
const PARALLELISM = 1;
const DEFAULT_COST = 16384;

export interface PinHasher {
  /** Returns `scrypt$cost$blockSize$parallelism$salt$hash`. The PIN is never part of it. */
  hash(pin: string): Promise<string>;
  /** Never throws: anything that is not a valid hash, or does not match, is `false`. */
  verify(pin: string, stored: string): Promise<boolean>;
}

function derive(
  pin: string,
  salt: Buffer,
  cost: number,
  blockSize: number,
  parallelism: number,
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(
      pin,
      salt,
      KEY_LENGTH,
      {
        N: cost,
        r: blockSize,
        p: parallelism,
        maxmem: 128 * cost * blockSize * 2,
      },
      (error, key) => {
        if (error) {
          reject(error);
        } else {
          resolve(key);
        }
      },
    );
  });
}

/**
 * PIN hashing with Node's built-in scrypt, a random salt per PIN, and a constant-time comparison.
 * The cost is stored inside the hash, so it can be raised later without invalidating old hashes.
 */
export function createPinHasher(
  options: { cost?: number } = {},
): PinHasher {
  const cost = options.cost ?? DEFAULT_COST;

  return {
    async hash(pin) {
      const salt = randomBytes(SALT_LENGTH);
      const key = await derive(pin, salt, cost, BLOCK_SIZE, PARALLELISM);
      return [
        PREFIX,
        cost.toString(),
        BLOCK_SIZE.toString(),
        PARALLELISM.toString(),
        salt.toString("base64"),
        key.toString("base64"),
      ].join("$");
    },

    async verify(pin, stored) {
      try {
        const parts = stored.split("$");
        if (parts.length !== 6 || parts[0] !== PREFIX) {
          return false;
        }
        const [, costText, blockText, parallelText, saltText, keyText] =
          parts as [string, string, string, string, string, string];
        const storedCost = Number(costText);
        const storedBlock = Number(blockText);
        const storedParallel = Number(parallelText);
        const salt = Buffer.from(saltText, "base64");
        const expected = Buffer.from(keyText, "base64");
        if (
          !Number.isInteger(storedCost) ||
          !Number.isInteger(storedBlock) ||
          !Number.isInteger(storedParallel) ||
          salt.length === 0 ||
          expected.length === 0
        ) {
          return false;
        }
        const actual = await derive(
          pin,
          salt,
          storedCost,
          storedBlock,
          storedParallel,
        );
        return (
          actual.length === expected.length && timingSafeEqual(actual, expected)
        );
      } catch {
        return false;
      }
    },
  };
}
