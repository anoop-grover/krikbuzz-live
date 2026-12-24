import type { PublicUser } from '@krikbuzz/shared';
import type { PrismaClient, User } from '../../generated/prisma/client.js';

/** The only place a User row becomes client-visible, so the password hash cannot leak. */
export const toPublicUser = (
  user: Pick<User, 'id' | 'name' | 'email' | 'roleName'>,
): PublicUser => ({ id: user.id, name: user.name, email: user.email, role: user.roleName });

export function createUsersService(prisma: PrismaClient) {
  return {
    async findPublicById(id: string): Promise<PublicUser | null> {
      const user = await prisma.user.findUnique({
        where: { id },
        select: { id: true, name: true, email: true, roleName: true },
      });
      return user && toPublicUser(user);
    },
  };
}

export type UsersService = ReturnType<typeof createUsersService>;
