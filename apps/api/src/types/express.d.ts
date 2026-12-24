import type { PublicUser } from '@krikbuzz/shared';

declare global {
  namespace Express {
    interface Locals {
      /** Set by the authenticate middleware. */
      user?: PublicUser;
    }
  }
}
