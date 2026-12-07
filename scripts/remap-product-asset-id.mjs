import fs from 'node:fs';

const [file, fromId, toId] = process.argv.slice(2);
if (!file || !fromId || !toId) {
  throw new Error('Usage: node remap-product-asset-id.mjs <json-file> <from-id> <to-id>');
}

const remap = (value) => {
  if (typeof value === 'string') return value.split(fromId).join(toId);
  if (Array.isArray(value)) return value.map(remap);
  if (!value || typeof value !== 'object') return value;

  const result = {};
  for (const [key, child] of Object.entries(value)) {
    const nextKey = key.split(fromId).join(toId);
    const nextValue = remap(child);
    if (typeof result[nextKey] === 'number' && typeof nextValue === 'number') {
      result[nextKey] += nextValue;
    } else if (!(nextKey in result)) {
      result[nextKey] = nextValue;
    }
  }
  return result;
};

const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
const temporary = `${file}.tmp`;
fs.writeFileSync(temporary, JSON.stringify(remap(parsed)));
fs.renameSync(temporary, file);
