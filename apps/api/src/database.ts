import { config } from 'dotenv';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PrismaClient } from '@prisma/client';

const apiDirectory = resolve(dirname(fileURLToPath(import.meta.url)), '..');
config({ path: resolve(apiDirectory, '.env') });
config({ path: resolve(apiDirectory, '../../.env') });

export const prisma = new PrismaClient();
