// Sets a person's own password from this machine's terminal: for the first login on a server, or when one is forgotten.
//   npm run password -- Dumitru
// It asks twice and does not show what is typed. That person's other sessions end. The app can keep running.
import readline from 'node:readline';

const name = process.argv.slice(2).join(' ').trim();
const { one, all, db } = await import('../lib/db.js');
const auth = await import('../lib/auth.js');

const user = name ? one('SELECT id, name FROM users WHERE name = ? COLLATE NOCASE', name) : null;
if (!user) {
  console.log(`Usage: npm run password -- <name>. The people: ${all('SELECT name FROM users ORDER BY id').map(u => u.name).join(', ')}.`);
  process.exit(1);
}

// Piped input (a script) gives one line per question; a terminal gets a hidden prompt.
const lines = [];
let waiting = null;
if (!process.stdin.isTTY) {
  const rl = readline.createInterface({ input: process.stdin });
  rl.on('line', l => (waiting ? (waiting(l), waiting = null) : lines.push(l)));
  rl.on('close', () => waiting?.(''));
}
function ask(prompt) {
  process.stdout.write(prompt);
  if (!process.stdin.isTTY) return new Promise(r => (lines.length ? r(lines.shift()) : (waiting = r))).then(v => { process.stdout.write('\n'); return v; });
  return new Promise(resolve => {
    const stdin = process.stdin;
    let s = '';
    const onData = chunk => {
      for (const c of chunk) {
        if (c === '\r' || c === '\n') { stdin.setRawMode(false); stdin.pause(); stdin.off('data', onData); process.stdout.write('\n'); return resolve(s); }
        if (c === '\u0003') { stdin.setRawMode(false); process.stdout.write('\n'); process.exit(130); } // Ctrl-C
        s = c === '\u007f' || c === '\b' ? s.slice(0, -1) : s + c;
      }
    };
    stdin.setRawMode(true);
    stdin.setEncoding('utf8');
    stdin.on('data', onData);
    stdin.resume();
  });
}

const first = await ask(`New password for ${user.name} (at least ${auth.PASSWORD_MIN} characters): `);
const problem = auth.passwordProblem(first);
if (problem) { console.log(problem); process.exit(1); }
if (await ask('The same again: ') !== first) { console.log('The two passwords differ. Nothing was changed.'); process.exit(1); }
await auth.setPassword(user.id, first);
console.log(`${user.name} has a new password. Their other sessions are logged out.`);
db.close();
process.exit(0);
