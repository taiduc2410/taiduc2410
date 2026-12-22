import { createPartyServer, getLanAddresses } from './app.js';

const PORT = Number(process.env.PORT ?? 3001);
const HOST = process.env.HOST ?? '0.0.0.0';

async function main() {
  const server = await createPartyServer();
  await server.listen(PORT, HOST);

  console.log(`\n🎉 PartyBox Realtime Server running!`);
  console.log(`   ➜ Local:   http://localhost:${PORT}`);
  for (const ip of getLanAddresses()) {
    console.log(`   ➜ Network: http://${ip}:${PORT}`);
  }
  console.log('');

  const shutdown = async () => {
    await server.close();
    process.exit(0);
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch((err) => {
  console.error('Failed to start PartyBox server:', err);
  process.exit(1);
});
