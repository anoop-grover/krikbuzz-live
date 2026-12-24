import type { AuthResponse } from '@krikbuzz/shared';
import { Prisma, type PrismaClient, type User } from '../../generated/prisma/client.js';
import { AppError } from '../../utils/errors.js';
import { toPublicUser } from '../users/users.service.js';
import type { LoginInput, SignupInput } from './auth.schemas.js';
import { hashPassword, verifyPassword } from './password.js';
import type { TokenService } from './tokens.js';

export function createAuthService(prisma: PrismaClient, tokens: TokenService) {
  const respond = (user: User): AuthResponse => ({
    token: tokens.issue(user.id),
    user: toPublicUser(user),
  });

  return {
    async signup({ email, password, name }: SignupInput): Promise<AuthResponse> {
      const passwordHash = await hashPassword(password);
      try {
        return respond(
          await prisma.user.create({ data: { email, name, passwordHash, roleName: 'FAN' } }),
        );
      } catch (error) {
        // Relying on the unique index also settles two simultaneous signups.
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
          throw new AppError(409, 'EMAIL_TAKEN', 'An account with this email already exists.');
        }
        throw error;
      }
    },

    async login({ email, password }: LoginInput): Promise<AuthResponse> {
      const user = await prisma.user.findUnique({ where: { email } });
      if (!(await verifyPassword(user?.passwordHash, password)) || !user) {
        throw new AppError(401, 'INVALID_CREDENTIALS', 'Email or password is incorrect.');
      }
      return respond(user);
    },
  };
}

export type AuthService = ReturnType<typeof createAuthService>;
