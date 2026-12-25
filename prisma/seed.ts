import { createPrisma } from '../apps/api/src/config/database.js';
import { signupSchema } from '../apps/api/src/modules/auth/auth.schemas.js';
import { hashPassword } from '../apps/api/src/modules/auth/password.js';
import { seedDemoMatch } from '../apps/api/src/modules/matches/demo-match.js';

const { DATABASE_URL, SEED_ADMIN_EMAIL, SEED_ADMIN_PASSWORD } = process.env;
if (!DATABASE_URL) throw new Error('DATABASE_URL is not set. Copy .env.example to .env first.');

const prisma = createPrisma({ url: DATABASE_URL, poolMax: 2 });

try {
  await seedDemoMatch(prisma);
  console.log('Demo match ready (id: demo).');

  if (SEED_ADMIN_EMAIL && SEED_ADMIN_PASSWORD) {
    const { email, password, name } = signupSchema.parse({
      email: SEED_ADMIN_EMAIL,
      password: SEED_ADMIN_PASSWORD,
      name: 'Admin',
    });
    const passwordHash = await hashPassword(password);
    // Resets the password too, so nobody keeps access by signing up with this email first.
    await prisma.user.upsert({
      where: { email },
      create: { email, name, passwordHash, roleName: 'ADMIN' },
      update: { passwordHash, roleName: 'ADMIN' },
    });
    console.log(`Admin account ready (${email}).`);
  } else {
    console.log('No admin created: set SEED_ADMIN_EMAIL and SEED_ADMIN_PASSWORD to add one.');
  }
} finally {
  await prisma.$disconnect();
}
