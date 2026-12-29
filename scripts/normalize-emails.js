// Normaliza (sem espaços nas pontas, minúsculas) os e-mails já cadastrados de passageiros e motoristas.
// Rode ANTES de publicar a versão da API que normaliza o e-mail no login, senão quem foi cadastrado
// com maiúsculas (ex.: "Maria@Gmail.com") deixa de conseguir entrar.
//
//   node scripts/normalize-emails.js           -> só mostra o que mudaria (não grava nada)
//   node scripts/normalize-emails.js --apply   -> grava as mudanças
//
// Usa a mesma variável da API: DB_CONNECTION_PROD (.env).
// Contas que virariam o MESMO e-mail (ex.: "Maria@x.com" e "maria@x.com") NÃO são alteradas:
// aparecem na lista de conflitos para você decidir qual manter (desative ou corrija a outra pelo painel).
import mongoose from 'mongoose';
import dotenv from 'dotenv';
import { normalizeEmail } from '../util/normalizeEmail.js';

dotenv.config();

const APPLY = process.argv.includes('--apply');
const COLLECTIONS = [
  { label: 'Passageiros', name: 'passengers' },
  { label: 'Motoristas', name: 'drivers' },
];

async function processCollection({ label, name }) {
  const col = mongoose.connection.db.collection(name);
  const docs = await col.find({}, { projection: { email: 1, name: 1, ativo: 1 } }).toArray();

  // agrupa pelo e-mail normalizado para achar conflitos
  const groups = new Map();
  for (const d of docs) {
    if (typeof d.email !== 'string') continue;
    const key = normalizeEmail(d.email);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(d);
  }

  const changes = [];
  const conflicts = [];
  for (const [key, list] of groups) {
    const needsChange = list.filter((d) => d.email !== key);
    if (!needsChange.length) continue;
    if (list.length > 1) conflicts.push({ key, list });
    else changes.push({ doc: list[0], to: key });
  }

  console.log(`\n${label}: ${docs.length} cadastro(s), ${changes.length} a normalizar, ${conflicts.length} conflito(s)`);
  for (const { doc, to } of changes) console.log(`  ${doc.email}  ->  ${to}   (${doc.name ?? 'sem nome'})`);
  for (const { key, list } of conflicts) {
    console.log(`  CONFLITO (não alterado): todos virariam "${key}"`);
    for (const d of list) console.log(`     - ${d.email}  (${d.name ?? 'sem nome'}, id ${d._id}${d.ativo === false ? ', desativado' : ''})`);
  }

  if (APPLY) {
    for (const { doc, to } of changes) await col.updateOne({ _id: doc._id, email: doc.email }, { $set: { email: to } });
    if (changes.length) console.log(`  ${changes.length} e-mail(s) atualizado(s).`);
  }
  return { changes: changes.length, conflicts: conflicts.length };
}

async function main() {
  if (!process.env.DB_CONNECTION_PROD) {
    console.error('DB_CONNECTION_PROD não definido no .env.');
    process.exitCode = 1;
    return;
  }
  await mongoose.connect(process.env.DB_CONNECTION_PROD);
  console.log(`Banco: ${mongoose.connection.name} — modo: ${APPLY ? 'GRAVAR (--apply)' : 'só conferir (nada é gravado)'}`);
  let total = { changes: 0, conflicts: 0 };
  for (const c of COLLECTIONS) {
    const r = await processCollection(c);
    total = { changes: total.changes + r.changes, conflicts: total.conflicts + r.conflicts };
  }
  console.log(`\nTotal: ${total.changes} a normalizar, ${total.conflicts} conflito(s).`);
  if (!APPLY && total.changes) console.log('Para gravar, rode de novo com --apply.');
  if (total.conflicts) console.log('Resolva os conflitos pelo painel admin e rode o script de novo.');
}

try {
  await main();
} catch (err) {
  console.error('Falhou:', err.message);
  process.exitCode = 1;
} finally {
  await mongoose.disconnect();
}
