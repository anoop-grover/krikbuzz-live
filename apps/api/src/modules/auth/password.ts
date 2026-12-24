import { hash, verify } from '@node-rs/argon2';

// Argon2id (the library default) with OWASP's 19 MiB / 2 iteration profile.
// Runs off the main thread, so logins will not stall the live ball feed.
const OPTIONS = { memoryCost: 19_456, timeCost: 2, parallelism: 1 };

export const hashPassword = (password: string): Promise<string> => hash(password, OPTIONS);

let dummyHash: Promise<string> | undefined;

/** Does the same work when the user does not exist, so timing does not reveal which emails do. */
export async function verifyPassword(
  storedHash: string | undefined,
  password: string,
): Promise<boolean> {
  dummyHash ??= hashPassword('no such user');
  const matches = await verify(storedHash ?? (await dummyHash), password);
  return storedHash !== undefined && matches;
}
