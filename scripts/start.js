// Lanzador de Electron que limpia NODE_OPTIONS.
// Algunos entornos definen NODE_OPTIONS=--use-system-ca, que Electron rechaza
// ("--use-system-ca is not allowed in NODE_OPTIONS"). Lo eliminamos solo para
// el proceso hijo de Electron.
const path = require('path');
const { spawn } = require('child_process');
const electron = require('electron');

const env = { ...process.env };
delete env.NODE_OPTIONS;

const child = spawn(electron, [path.join(__dirname, '..')], {
  stdio: 'inherit',
  env,
});

child.on('close', (code) => process.exit(code ?? 0));
