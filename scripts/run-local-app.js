#!/usr/bin/env node
/* global __dirname */

// Start the real API and Expo together. No credentials are written to the app.
const { spawn } = require('node:child_process');
const { existsSync } = require('node:fs');
const { networkInterfaces } = require('node:os');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const python = path.join(root, 'backend', '.venv', 'bin', 'python');
const port = Number(process.env.AROVATE_LOCAL_PORT || 8001);
const children = new Set();
let stopping = false;

function stop(code = 0) {
  if (stopping) return;
  stopping = true;
  process.exitCode = code;
  for (const child of children) child.kill('SIGTERM');
  const timer = setTimeout(() => {
    for (const child of children) child.kill('SIGKILL');
  }, 5000);
  timer.unref();
}

function launch(command, args, env = process.env) {
  const child = spawn(command, args, { cwd: root, env, stdio: 'inherit' });
  children.add(child);
  child.on('error', error => { console.error(`Could not start a local service: ${error.message}`); stop(1); });
  child.on('exit', code => {
    children.delete(child);
    if (!stopping) stop(code ?? 1);
  });
  return child;
}

function localHost() {
  if (process.env.AROVATE_LOCAL_HOST) {
    const host = process.env.AROVATE_LOCAL_HOST;
    if (!/^\d{1,3}(\.\d{1,3}){3}$/.test(host) || host.split('.').some(part => Number(part) > 255)) {
      throw new Error('AROVATE_LOCAL_HOST must be your computer’s IPv4 address.');
    }
    return host;
  }
  const candidates = [...new Set(Object.values(networkInterfaces()).flat().filter(address =>
    address && address.family === 'IPv4' && !address.internal &&
    /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(address.address)
  ).map(address => address.address))];
  if (candidates.length !== 1) {
    throw new Error('Set AROVATE_LOCAL_HOST to your computer’s hotspot/LAN IPv4 address; automatic selection is ambiguous.');
  }
  return candidates[0];
}

async function main() {
  if (!existsSync(python)) throw new Error('Run python3.12 backend/manage.py setup first (Python 3.12 or newer).');
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('AROVATE_LOCAL_PORT must be a valid TCP port.');
  const args = process.argv.slice(2);
  if (args.some(arg => ['--tunnel', '--localhost', '--host'].includes(arg) || arg.startsWith('--host='))) {
    throw new Error('This launcher uses LAN mode so the phone can reach the local API. Use npm start for other Expo modes.');
  }
  const host = localHost();
  const api = `http://${host}:${port}`;
  // Refuse an occupied port: never attach the app to an unrelated server.
  const net = require('node:net');
  await new Promise((resolve, reject) => {
    const probe = net.createServer();
    probe.once('error', () => reject(new Error(`Port ${port} is unavailable. Stop the existing API or choose AROVATE_LOCAL_PORT.`)));
    probe.listen(port, '0.0.0.0', () => probe.close(resolve));
  });
  if (stopping) return;
  const backend = launch(python, [path.join(root, 'backend', 'manage.py'), 'run', '--host', '0.0.0.0', '--port', String(port)]);
  let ready = false;
  for (let attempt = 0; attempt < 60 && !stopping; attempt++) {
    try {
      const response = await fetch(`http://127.0.0.1:${port}/api/health`, { signal: AbortSignal.timeout(1000) });
      const health = await response.json();
      if (response.ok && health.service === 'AroVate API' && health.status === 'healthy') { ready = true; break; }
    } catch { /* Wait for database initialization and the API socket. */ }
    await new Promise(resolve => setTimeout(resolve, 500));
  }
  if (stopping) return;
  if (!ready || backend.exitCode !== null) throw new Error('The API did not become healthy. Review its startup output.');
  console.log(`\nLocal API ready at ${api}. Keep this terminal open. Ctrl+C stops both services.\n`);
  launch(process.execPath, [path.join(root, 'node_modules', 'expo', 'bin', 'cli'), 'start', '--lan', ...args], {
    ...process.env,
    EXPO_PUBLIC_API_URL: api,
    REACT_NATIVE_PACKAGER_HOSTNAME: host,
  });
}

process.on('SIGINT', () => stop(0));
process.on('SIGTERM', () => stop(0));
main().catch(error => { console.error(error.message); stop(1); });
