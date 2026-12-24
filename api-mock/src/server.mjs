import { startMockServer } from './app.mjs';

startMockServer()
  .then((instance) => {
    console.log(`BornFluent API mock listening on http://${instance.host}:${instance.port}`);
    console.log(`  health:   http://localhost:${instance.port}/health`);
    console.log(`  api base: http://localhost:${instance.port}/api/v1`);
  })
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });
