import { ConfigError, loadConfig } from './common/config';
import { createApp } from './create-app';

try {
  const config = loadConfig(process.env);
  const app = await createApp(config);
  await app.listen(config.API_PORT, config.API_HOST);
} catch (error) {
  if (!(error instanceof ConfigError)) throw error;
  console.error(error.message);
  process.exitCode = 1;
}
