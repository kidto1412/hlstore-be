import { execSync } from 'child_process';

export default async function globalSetup() {
  // Run prisma migrations to ensure test DB schema is ready
  try {
    execSync('npx prisma db push --skip-generate', {
      stdio: 'inherit',
      env: { ...process.env, NODE_ENV: 'test' },
    });
  } catch (error) {
    console.error('Global setup failed:', error);
    process.exit(1);
  }
}
