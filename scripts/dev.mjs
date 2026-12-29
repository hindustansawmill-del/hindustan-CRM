import { spawn } from 'node:child_process';
import readline from 'node:readline';

const isWindows = process.platform === 'win32';
const npmCmd = isWindows ? 'npm.cmd' : 'npm';

const services = [
  { name: 'api', color: '\x1b[36m', args: ['run', 'dev:api'] },
  { name: 'web', color: '\x1b[32m', args: ['run', 'dev:web'] },
];

const reset = '\x1b[0m';
const children = [];
let shuttingDown = false;

function pipeLines(stream, label, color, target) {
  if (!stream) return;
  const rl = readline.createInterface({ input: stream });
  rl.on('line', (line) => {
    target.write(`${color}[${label}]${reset} ${line}\n`);
  });
}

function stopChild(child) {
  if (!child || child.exitCode !== null || child.killed) return;
  if (isWindows && child.pid) {
    spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], {
      stdio: 'ignore',
      windowsHide: true,
    });
  } else {
    child.kill('SIGTERM');
  }
}

function shutdown(exitCode = 0) {
  if (shuttingDown) return;
  shuttingDown = true;
  for (const child of children) {
    stopChild(child);
  }
  setTimeout(() => process.exit(exitCode), 250).unref();
}

process.on('SIGINT', () => shutdown(0));
process.on('SIGTERM', () => shutdown(0));

for (const svc of services) {
  const child = spawn(npmCmd, svc.args, {
    stdio: ['ignore', 'pipe', 'pipe'],
    shell: isWindows,
    env: process.env,
  });

  children.push(child);
  pipeLines(child.stdout, svc.name, svc.color, process.stdout);
  pipeLines(child.stderr, svc.name, svc.color, process.stderr);

  child.on('exit', (code, signal) => {
    if (!shuttingDown) {
      const reason = signal ? `signal ${signal}` : `code ${code ?? 0}`;
      process.stderr.write(`${svc.color}[${svc.name}]${reset} exited (${reason}). Stopping all services.\n`);
      shutdown(code ?? 1);
    }
  });
}

process.stdout.write('Starting Hindustan CRM (API + Web) in a single command...\n');
