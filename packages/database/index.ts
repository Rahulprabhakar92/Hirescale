import { PrismaClient,Prisma } from './generated/prisma/client'; // Adjust path if not custom
import { PrismaPg } from '@prisma/adapter-pg';

// 1. Create the adapter with your DB URL
const adapter = new PrismaPg({ 
  connectionString: process.env.DATABASE_URL! 
});

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

// 2. Pass { adapter } into PrismaClient
export const prisma =
  globalForPrisma.prisma ?? new PrismaClient({ adapter });

if (process.env.NODE_ENV !== 'production') {
  globalForPrisma.prisma = prisma;
}
export {Prisma}