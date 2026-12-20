import { NestFactory } from '@nestjs/core';
import { AppModule } from '../app.module.js';
import { APP_CONFIG, type AppConfig } from '../config/env.js';
import { type Database, PRISMA } from './prisma.js';
import { seedDemo } from './seed/seed.js';

const COMMANDS = ['seed', 'reset'] as const;
type Command = (typeof COMMANDS)[number];

async function main(command: Command): Promise<void> {
  // The seed runs through the real services, so it boots the application context (no HTTP server).
  const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error', 'warn'] });
  try {
    const result = await seedDemo(app.get<Database>(PRISMA), app.get<AppConfig>(APP_CONFIG), app, {
      reset: command === 'reset',
    });
    if (result) {
      console.warn(
        `✓ demo data seeded: ${result.projects} projects, ${result.materials} materials for ${result.user.email}`,
      );
    } else {
      console.warn(
        '• demo data already present — kept; missing Green Wave staff accounts and rule sign-offs added (use "reset" to recreate)',
      );
    }
  } finally {
    await app.close();
  }
}

const command = process.argv[2] as Command;
if (!COMMANDS.includes(command)) {
  console.error(`Usage: node dist/db/cli.js <${COMMANDS.join('|')}>`);
  process.exit(1);
}
main(command).catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
